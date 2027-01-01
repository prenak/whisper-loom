import { LOCAL_CLEANUP_EXTRA_BODY, TIMINGS } from "../../shared/defaults";
import { normalizeTranscript, type CleanupOptions, type CleanupResult } from "./types";

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    cost?: number;
  };
  error?: { message?: string };
}

export class LlmCleanupProvider {
  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  async cleanup(rawText: string, options: CleanupOptions): Promise<CleanupResult> {
    const trimmed = normalizeTranscript(rawText);
    if (!trimmed) {
      return { text: "", fellBack: false };
    }

    const timeoutMs = options.timeoutMs ?? TIMINGS.CLEANUP_TIMEOUT_MS;
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(new Error("Cleanup timed out")), timeoutMs);

    const onCallerAbort = () => timeoutController.abort(options.signal?.reason ?? new Error("Cancelled"));
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        throw new Error("Cancelled");
      }
      options.signal.addEventListener("abort", onCallerAbort, { once: true });
    }

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (options.apiKey) {
        headers.Authorization = `Bearer ${options.apiKey}`;
      }
      if (options.backend === "openrouter") {
        headers["X-Title"] = "Whisper Loom";
      }

      const body: Record<string, unknown> = {
        model: options.model,
        temperature: 0,
        max_tokens: 512,
        messages: [
          { role: "system", content: options.systemPrompt },
          { role: "user", content: trimmed },
        ],
      };

      if (options.backend === "local") {
        Object.assign(body, LOCAL_CLEANUP_EXTRA_BODY);
      } else {
        body.usage = { include: true };
      }

      const url = `${options.baseUrl.replace(/\/$/, "")}/chat/completions`;
      const response = await this.fetchFn(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: timeoutController.signal,
      });

      const data = (await response.json().catch(() => ({}))) as ChatCompletionResponse;
      if (!response.ok) {
        return {
          text: trimmed,
          fellBack: true,
          error: data.error?.message || `HTTP ${response.status}`,
        };
      }

      const content = data.choices?.[0]?.message?.content;
      const cleaned = typeof content === "string" ? normalizeTranscript(content) : "";
      if (!cleaned) {
        return {
          text: trimmed,
          fellBack: true,
          error: "Empty cleanup response",
        };
      }

      return {
        text: cleaned,
        fellBack: false,
        costUsd: data.usage?.cost,
      };
    } catch (error) {
      if (options.signal?.aborted) {
        throw error;
      }
      return {
        text: trimmed,
        fellBack: true,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onCallerAbort);
    }
  }

  async warmUpLocal(baseUrl: string, apiKey: string, model: string): Promise<void> {
    if (!baseUrl || !model) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      await this.fetchFn(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 1,
          ...LOCAL_CLEANUP_EXTRA_BODY,
          messages: [{ role: "user", content: "ok" }],
        }),
        signal: controller.signal,
      });
    } catch {
      // Best-effort warm-up only; ignore failures.
    } finally {
      clearTimeout(timer);
    }
  }
}
