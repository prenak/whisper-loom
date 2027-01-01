import crypto from "node:crypto";
import fs from "node:fs/promises";
import { TIMINGS } from "../shared/defaults";
import type {
  AppSettings,
  DictationStatus,
  HelperEvent,
  HistoryItem,
  PillStatePayload,
} from "../shared/types";
import type { LlmCleanupProvider } from "./providers/llm-cleanup";
import type { SttProvider } from "./providers/types";

export interface OrchestratorDeps {
  getSettings: () => AppSettings;
  getApiKey: (backend: "local" | "openrouter") => string;
  getSttProvider: (backend: "local" | "openrouter") => SttProvider;
  cleanupProvider: LlmCleanupProvider;
  pasteText: (text: string, restoreClipboard: boolean) => Promise<{ ok: boolean; error?: string }>;
  cancelHelperRecording: () => void;
  onStateChange: (payload: PillStatePayload) => void;
  onHistoryAdded: (item: HistoryItem) => void;
  deleteFile?: (filePath: string) => Promise<void>;
}

export class DictationOrchestrator {
  private status: DictationStatus = "idle";
  private abortController: AbortController | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private recordingStartedAt: number | undefined;
  private readonly deleteFile: (filePath: string) => Promise<void>;

  constructor(private readonly deps: OrchestratorDeps) {
    this.deleteFile =
      deps.deleteFile ??
      (async (filePath: string) => {
        try {
          await fs.unlink(filePath);
        } catch {
          // Ignore missing file on cleanup
        }
      });
  }

  getStatus(): DictationStatus {
    return this.status;
  }

  async handleHelperEvent(ev: HelperEvent): Promise<void> {
    switch (ev.event) {
      case "fn_down":
        this.clearHideTimer();
        if (this.status !== "idle" && this.status !== "done" && this.status !== "cancelled" && this.status !== "error") {
          return;
        }
        this.recordingStartedAt = Date.now();
        this.setState("recording", { rms: 0, startedAt: this.recordingStartedAt });
        break;

      case "level":
        if (this.status === "recording") {
          this.deps.onStateChange({
            status: "recording",
            rms: ev.rms,
            backend: this.deps.getSettings().backend,
            startedAt: this.recordingStartedAt,
          });
        }
        break;

      case "cancel":
        if (ev.reason === "esc") {
          this.cancelActive("Cancelled");
        } else {
          // Short tap (<200ms) or Fn+combo key — silently return to idle without error toast
          this.abortInFlight();
          this.setState("idle");
        }
        break;

      case "fn_up":
        await this.processRecording(ev.wavPath, ev.durationMs);
        break;

      case "error":
        if (this.status === "recording") {
          this.setState("error", { message: ev.message });
          this.scheduleIdle(TIMINGS.PILL_ERROR_HIDE_MS);
        }
        break;

      default:
        break;
    }
  }

  cancelActive(message = "Cancelled"): void {
    this.deps.cancelHelperRecording();
    this.abortInFlight();
    if (this.status !== "idle") {
      this.setState("cancelled", { message });
      this.scheduleIdle(TIMINGS.PILL_DONE_HIDE_MS);
    }
  }

  dispose(): void {
    this.clearHideTimer();
    this.abortInFlight();
  }

  private async processRecording(wavPath: string, durationMs: number): Promise<void> {
    if (durationMs < TIMINGS.MIN_HOLD_MS) {
      await this.deleteFile(wavPath);
      this.setState("idle");
      return;
    }

    const settings = this.deps.getSettings();
    const backend = settings.backend;
    const providerCfg = backend === "local" ? settings.local : settings.openrouter;
    const apiKey = this.deps.getApiKey(backend);
    const sttProvider = this.deps.getSttProvider(backend);

    const controller = new AbortController();
    this.abortController = controller;
    const startedAt = Date.now();

    try {
      this.setState("transcribing", { message: "Transcribing..." });
      const sttResult = await sttProvider.transcribe(wavPath, {
        baseUrl: providerCfg.baseUrl,
        apiKey,
        model: providerCfg.sttModel,
        language: settings.language,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (sttResult.skippedSilence || !sttResult.normalizedText) {
        this.setState("idle");
        return;
      }

      let finalText = sttResult.normalizedText;
      let totalCostUsd = sttResult.costUsd;
      let usedCleanupModel: string | undefined;
      let cleanupStatus: HistoryItem["cleanupStatus"] = "raw";
      let cleanupError: string | undefined;

      if (settings.cleanupEnabled) {
        this.setState("cleaning", { message: "Polishing..." });
        const cleanupTimeoutMs =
          backend === "local" ? TIMINGS.LOCAL_CLEANUP_TIMEOUT_MS : TIMINGS.OPENROUTER_CLEANUP_TIMEOUT_MS;
        const cleanupResult = await this.deps.cleanupProvider.cleanup(sttResult.normalizedText, {
          backend,
          baseUrl: providerCfg.baseUrl,
          apiKey,
          model: providerCfg.cleanupModel,
          systemPrompt: settings.cleanupPrompt,
          timeoutMs: cleanupTimeoutMs,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        finalText = cleanupResult.text;
        usedCleanupModel = cleanupResult.fellBack ? undefined : providerCfg.cleanupModel;
        cleanupStatus = cleanupResult.fellBack ? "fallback" : "polished";
        cleanupError = cleanupResult.error;
        if (typeof cleanupResult.costUsd === "number") {
          totalCostUsd = (totalCostUsd ?? 0) + cleanupResult.costUsd;
        }
      }

      if (controller.signal.aborted) return;

      this.setState("pasting", { message: "Pasting..." });
      const pasteRes = await this.deps.pasteText(finalText, settings.restoreClipboard);
      if (!pasteRes.ok) {
        throw new Error(pasteRes.error || "Failed to paste text");
      }

      this.deps.onHistoryAdded({
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        backend,
        sttModel: providerCfg.sttModel,
        cleanupModel: usedCleanupModel,
        cleanupStatus,
        cleanupError,
        rawText: sttResult.rawText,
        finalText,
        durationMs,
        latencyMs: Date.now() - startedAt,
        costUsd: totalCostUsd,
      });

      this.setState("done", { message: "Pasted" });
      this.scheduleIdle(TIMINGS.PILL_DONE_HIDE_MS);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.setState("error", { message });
      this.scheduleIdle(TIMINGS.PILL_ERROR_HIDE_MS);
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      await this.deleteFile(wavPath);
    }
  }

  private abortInFlight(): void {
    if (this.abortController) {
      this.abortController.abort(new Error("Cancelled"));
      this.abortController = null;
    }
  }

  private setState(status: DictationStatus, extra: Partial<PillStatePayload> = {}): void {
    this.status = status;
    if (status !== "recording") {
      this.recordingStartedAt = undefined;
    }
    this.deps.onStateChange({
      status,
      backend: this.deps.getSettings().backend,
      ...extra,
    });
  }

  private scheduleIdle(delayMs: number): void {
    this.clearHideTimer();
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.setState("idle");
    }, delayMs);
  }

  private clearHideTimer(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }
}
