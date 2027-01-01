import fs from "node:fs/promises";
import type { ConnectionTestResult, ModelCatalog, ModelOption } from "../../shared/types";
import { normalizeTranscript, type SttProvider, type SttRequestOptions, type SttResult } from "./types";

interface OmlxSegment {
  text?: string;
  no_speech_prob?: number;
}

interface OmlxTranscriptionResponse {
  text?: string;
  duration?: number;
  segments?: OmlxSegment[];
  error?: { message?: string };
}

interface OmlxModelsResponse {
  data?: Array<{
    id: string;
    model_type?: string;
  }>;
  error?: { message?: string };
}

const SILENCE_NO_SPEECH_THRESHOLD = 0.85;

export class OmlxSttProvider implements SttProvider {
  readonly kind = "local" as const;

  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async transcribe(wavPath: string, options: SttRequestOptions): Promise<SttResult> {
    const wavBytes = await fs.readFile(wavPath);
    const formData = new FormData();
    formData.append("file", new Blob([wavBytes], { type: "audio/wav" }), "dictation.wav");
    formData.append("model", options.model);
    if (options.language && options.language !== "auto") {
      formData.append("language", options.language);
    }

    const headers: Record<string, string> = {};
    if (options.apiKey) {
      headers.Authorization = `Bearer ${options.apiKey}`;
    }

    const url = `${options.baseUrl.replace(/\/$/, "")}/audio/transcriptions`;
    const response = await this.fetchFn(url, {
      method: "POST",
      headers,
      body: formData,
      signal: options.signal,
    });

    const data = (await response.json().catch(() => ({}))) as OmlxTranscriptionResponse;
    if (!response.ok) {
      throw new Error(data.error?.message || `oMLX STT failed with HTTP ${response.status}`);
    }

    const segments = Array.isArray(data.segments) ? data.segments : [];
    const allSilent =
      segments.length > 0 &&
      segments.every(
        (seg) => typeof seg.no_speech_prob === "number" && seg.no_speech_prob >= SILENCE_NO_SPEECH_THRESHOLD,
      );

    if (allSilent) {
      return {
        rawText: data.text ?? "",
        normalizedText: "",
        skippedSilence: true,
        durationSec: data.duration,
      };
    }

    const rawText = data.text ?? "";
    const normalizedText = normalizeTranscript(rawText);

    return {
      rawText,
      normalizedText,
      skippedSilence: normalizedText.length === 0,
      durationSec: data.duration,
    };
  }

  async listModels(baseUrl: string, apiKey: string): Promise<ModelCatalog> {
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const url = `${baseUrl.replace(/\/$/, "")}/models`;
    const response = await this.fetchFn(url, { headers });
    const data = (await response.json().catch(() => ({}))) as OmlxModelsResponse;
    if (!response.ok) {
      throw new Error(data.error?.message || `oMLX /models failed with HTTP ${response.status}`);
    }

    const sttModels: ModelOption[] = [];
    const cleanupModels: ModelOption[] = [];

    for (const item of data.data ?? []) {
      const opt: ModelOption = { id: item.id, name: item.id };
      if (item.model_type === "audio_stt" || /whisper|asr|parakeet/i.test(item.id)) {
        sttModels.push(opt);
      } else {
        cleanupModels.push(opt);
      }
    }

    return { sttModels, cleanupModels };
  }

  async testConnection(baseUrl: string, apiKey: string): Promise<ConnectionTestResult> {
    const start = Date.now();
    try {
      const catalog = await this.listModels(baseUrl, apiKey);
      const total = catalog.sttModels.length + catalog.cleanupModels.length;
      return {
        ok: true,
        latencyMs: Date.now() - start,
        message: `Connected to oMLX (${catalog.sttModels.length} STT, ${catalog.cleanupModels.length} LLM — ${total} models)`,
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
