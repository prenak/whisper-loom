import fs from "node:fs/promises";
import type { ConnectionTestResult, ModelCatalog, ModelOption } from "../../shared/types";
import { normalizeTranscript, type SttProvider, type SttRequestOptions, type SttResult } from "./types";

interface OpenRouterTranscriptionResponse {
  text?: string;
  usage?: {
    seconds?: number;
    cost?: number;
  };
  error?: { message?: string };
}

interface OpenRouterListResponse {
  data?: Array<{
    id: string;
    name?: string;
  }>;
  error?: { message?: string };
}

const RECOMMENDED_CLEANUP_IDS = [
  "google/gemini-2.5-flash-lite",
  "mistralai/mistral-small-3.2-24b-instruct",
  "mistralai/mistral-small-2603",
  "google/gemini-3.1-flash-lite",
  "openai/gpt-4o-mini",
];

export class OpenRouterSttProvider implements SttProvider {
  readonly kind = "openrouter" as const;

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async transcribe(wavPath: string, options: SttRequestOptions): Promise<SttResult> {
    if (!options.apiKey) {
      throw new Error("OpenRouter API key is required");
    }

    const wavBytes = await fs.readFile(wavPath);
    const base64Audio = wavBytes.toString("base64");
    const url = `${options.baseUrl.replace(/\/$/, "")}/audio/transcriptions`;

    const body: Record<string, unknown> = {
      model: options.model,
      input_audio: {
        data: base64Audio,
        format: "wav",
      },
      response_format: "json",
    };
    if (options.language && options.language !== "auto") {
      body.language = options.language;
    }

    const response = await this.fetchFn(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "Whisper Loom",
      },
      body: JSON.stringify(body),
      signal: options.signal,
    });

    const data = (await response.json().catch(() => ({}))) as OpenRouterTranscriptionResponse;
    if (!response.ok) {
      throw new Error(data.error?.message || `OpenRouter STT failed with HTTP ${response.status}`);
    }

    const rawText = data.text ?? "";
    const normalizedText = normalizeTranscript(rawText);

    return {
      rawText,
      normalizedText,
      skippedSilence: normalizedText.length === 0,
      costUsd: data.usage?.cost,
      durationSec: data.usage?.seconds,
    };
  }

  async listModels(baseUrl: string, _apiKey: string): Promise<ModelCatalog> {
    const cleanBase = baseUrl.replace(/\/$/, "");
    const [sttRes, chatRes] = await Promise.all([
      this.fetchFn(`${cleanBase}/audio/transcriptions/models`),
      this.fetchFn(`${cleanBase}/models`),
    ]);

    const sttData = (await sttRes.json().catch(() => ({}))) as OpenRouterListResponse;
    if (!sttRes.ok) {
      throw new Error(sttData.error?.message || `OpenRouter STT models failed with HTTP ${sttRes.status}`);
    }

    const sttModels: ModelOption[] = (sttData.data ?? []).map((m) => ({
      id: m.id,
      name: m.name || m.id,
    }));

    // Prioritize verified Voxtral and Whisper Turbo/V3 at the top of the list
    const priorityOrder = [
      "mistralai/voxtral-mini-transcribe-3-1",
      "openai/whisper-large-v3-turbo",
      "openai/whisper-large-v3",
      "mistralai/voxtral-small-transcribe-3-1",
      "openai/whisper-1",
    ];
    sttModels.sort((a, b) => {
      const ia = priorityOrder.indexOf(a.id);
      const ib = priorityOrder.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.id.localeCompare(b.id);
    });

    let cleanupModels: ModelOption[] = RECOMMENDED_CLEANUP_IDS.map((id) => ({ id, name: id }));
    if (chatRes.ok) {
      const chatData = (await chatRes.json().catch(() => ({}))) as OpenRouterListResponse;
      const byId = new Map((chatData.data ?? []).map((m) => [m.id, m.name || m.id]));
      const pinnedIds = new Set(RECOMMENDED_CLEANUP_IDS);
      const presentPinned = RECOMMENDED_CLEANUP_IDS.filter((id) => byId.has(id)).map((id) => ({
        id,
        name: byId.get(id) ?? id,
      }));
      const extras = (chatData.data ?? [])
        .filter(
          (m) =>
            !pinnedIds.has(m.id) &&
            typeof m.id === "string" &&
            !/:free$|:extended$|image|vision-only|tts|whisper|embed/i.test(m.id),
        )
        .map((m) => ({ id: m.id, name: m.name || m.id }))
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 60);

      const combined = [...presentPinned, ...extras];
      if (combined.length > 0) {
        cleanupModels = combined;
      }
    }

    return { sttModels, cleanupModels };
  }

  async testConnection(baseUrl: string, apiKey: string): Promise<ConnectionTestResult> {
    const start = Date.now();
    if (!apiKey) {
      return {
        ok: false,
        latencyMs: 0,
        message: "OpenRouter API key is missing",
      };
    }

    try {
      const url = `${baseUrl.replace(/\/$/, "")}/key`;
      const response = await this.fetchFn(url, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });
      if (!response.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - start,
          message: `OpenRouter key check failed (HTTP ${response.status})`,
        };
      }
      return {
        ok: true,
        latencyMs: Date.now() - start,
        message: "Connected to OpenRouter (API key valid)",
      };
    } catch (error) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
