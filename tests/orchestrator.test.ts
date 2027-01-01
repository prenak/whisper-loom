import { describe, expect, it, vi } from "vitest";
import { DictationOrchestrator } from "../src/main/orchestrator";
import type { LlmCleanupProvider } from "../src/main/providers/llm-cleanup";
import type { SttProvider } from "../src/main/providers/types";
import { DEFAULT_SETTINGS } from "../src/shared/defaults";
import type { HistoryItem, PillStatePayload } from "../src/shared/types";

function createTestHarness(overrides?: {
  cleanupEnabled?: boolean;
  sttResult?: { rawText: string; normalizedText: string; skippedSilence?: boolean; costUsd?: number };
  cleanupResult?: { text: string; fellBack: boolean; costUsd?: number };
}) {
  const states: PillStatePayload[] = [];
  const history: HistoryItem[] = [];
  const deletedFiles: string[] = [];
  const pasted: Array<{ text: string; restore: boolean }> = [];
  const cancelHelperRecording = vi.fn();

  const sttProvider: SttProvider = {
    kind: "local",
    transcribe: vi.fn().mockResolvedValue(
      overrides?.sttResult ?? {
        rawText: " Um, test at 3pm, actually 4pm.",
        normalizedText: "Um, test at 3pm, actually 4pm.",
        skippedSilence: false,
      },
    ),
    listModels: vi.fn(),
    testConnection: vi.fn(),
  };

  const cleanupProvider = {
    cleanup: vi.fn().mockResolvedValue(
      overrides?.cleanupResult ?? {
        text: "Test at 4 PM.",
        fellBack: false,
      },
    ),
    warmUpLocal: vi.fn(),
  } as unknown as LlmCleanupProvider;

  const settings = {
    ...structuredClone(DEFAULT_SETTINGS),
    cleanupEnabled: overrides?.cleanupEnabled ?? true,
  };

  const orchestrator = new DictationOrchestrator({
    getSettings: () => settings,
    getApiKey: () => "test-key",
    getSttProvider: () => sttProvider,
    cleanupProvider,
    pasteText: async (text, restore) => {
      pasted.push({ text, restore });
      return { ok: true };
    },
    cancelHelperRecording,
    onStateChange: (payload) => states.push(payload),
    onHistoryAdded: (item) => history.push(item),
    deleteFile: async (p) => {
      deletedFiles.push(p);
    },
  });

  return { orchestrator, states, history, deletedFiles, pasted, sttProvider, cleanupProvider, cancelHelperRecording };
}

describe("DictationOrchestrator", () => {
  it("runs full flow: fn_down -> fn_up -> transcribe -> clean -> paste -> deletes wav", async () => {
    const h = createTestHarness();

    await h.orchestrator.handleHelperEvent({ event: "fn_down", ts: 1000 });
    await h.orchestrator.handleHelperEvent({ event: "level", rms: 0.42 });
    await h.orchestrator.handleHelperEvent({ event: "fn_up", wavPath: "/tmp/test.wav", durationMs: 1200 });

    expect(h.states.map((s) => s.status)).toEqual([
      "recording",
      "recording",
      "transcribing",
      "cleaning",
      "pasting",
      "done",
    ]);
    expect(h.pasted).toEqual([{ text: "Test at 4 PM.", restore: true }]);
    expect(h.deletedFiles).toEqual(["/tmp/test.wav"]);
    expect(h.history).toHaveLength(1);
    expect(h.history[0]?.finalText).toBe("Test at 4 PM.");
    expect(typeof h.states[0]?.startedAt).toBe("number");
    expect(h.states[1]?.startedAt).toBe(h.states[0]?.startedAt);
    h.orchestrator.dispose();
  });

  it("ignores accidental short taps (<200ms) and deletes wav without calling STT", async () => {
    const h = createTestHarness();

    await h.orchestrator.handleHelperEvent({ event: "fn_down", ts: 1000 });
    await h.orchestrator.handleHelperEvent({ event: "fn_up", wavPath: "/tmp/short.wav", durationMs: 80 });

    expect(h.sttProvider.transcribe).not.toHaveBeenCalled();
    expect(h.pasted).toHaveLength(0);
    expect(h.deletedFiles).toEqual(["/tmp/short.wav"]);
    expect(h.orchestrator.getStatus()).toBe("idle");
    h.orchestrator.dispose();
  });

  it("handles Esc cancel cleanly during recording", async () => {
    const h = createTestHarness();

    await h.orchestrator.handleHelperEvent({ event: "fn_down", ts: 1000 });
    await h.orchestrator.handleHelperEvent({ event: "cancel", reason: "esc" });

    expect(h.orchestrator.getStatus()).toBe("cancelled");
    expect(h.cancelHelperRecording).toHaveBeenCalledTimes(1);
    h.orchestrator.dispose();
  });

  it("silently returns to idle on Fn+combo_key cancel", async () => {
    const h = createTestHarness();

    await h.orchestrator.handleHelperEvent({ event: "fn_down", ts: 1000 });
    await h.orchestrator.handleHelperEvent({ event: "cancel", reason: "combo_key" });

    expect(h.orchestrator.getStatus()).toBe("idle");
    h.orchestrator.dispose();
  });

  it("skips Stage 2 cleanup when cleanupEnabled is false", async () => {
    const h = createTestHarness({ cleanupEnabled: false });

    await h.orchestrator.handleHelperEvent({ event: "fn_down", ts: 1000 });
    await h.orchestrator.handleHelperEvent({ event: "fn_up", wavPath: "/tmp/raw.wav", durationMs: 900 });

    expect(h.cleanupProvider.cleanup).not.toHaveBeenCalled();
    expect(h.pasted[0]?.text).toBe("Um, test at 3pm, actually 4pm.");
    h.orchestrator.dispose();
  });

  it("skips paste when STT detects silence", async () => {
    const h = createTestHarness({
      sttResult: { rawText: "", normalizedText: "", skippedSilence: true },
    });

    await h.orchestrator.handleHelperEvent({ event: "fn_down", ts: 1000 });
    await h.orchestrator.handleHelperEvent({ event: "fn_up", wavPath: "/tmp/silent.wav", durationMs: 900 });

    expect(h.pasted).toHaveLength(0);
    expect(h.deletedFiles).toEqual(["/tmp/silent.wav"]);
    expect(h.orchestrator.getStatus()).toBe("idle");
    h.orchestrator.dispose();
  });
});
