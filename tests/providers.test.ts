import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LlmCleanupProvider } from "../src/main/providers/llm-cleanup";
import { OmlxSttProvider } from "../src/main/providers/omlx-stt";
import { OpenRouterSttProvider } from "../src/main/providers/openrouter-stt";
import { normalizeTranscript, stripThinkBlocks } from "../src/main/providers/types";

describe("transcript normalization", () => {
  it("trims whitespace, collapses repeated spaces, and strips <think> blocks", () => {
    expect(stripThinkBlocks("<think>internal reasoning</think> Hello world.")).toBe("Hello world.");
    expect(normalizeTranscript("  Um,  hello.   Let's   test.  ")).toBe("Um, hello. Let's test.");
  });
});

describe("OmlxSttProvider", () => {
  let wavPath: string;

  beforeEach(async () => {
    wavPath = path.join(os.tmpdir(), `wl-test-${Date.now()}.wav`);
    await fs.writeFile(wavPath, Buffer.from("RIFFfakewavdata"));
  });

  afterEach(async () => {
    await fs.unlink(wavPath).catch(() => {});
  });

  it("posts multipart form-data with Bearer auth and normalizes text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          text: "  Hello   from oMLX. ",
          duration: 2.1,
          segments: [{ text: " Hello from oMLX.", no_speech_prob: 0.02 }],
        }),
        { status: 200 },
      ),
    );

    const provider = new OmlxSttProvider(fetchMock as unknown as typeof fetch);
    const result = await provider.transcribe(wavPath, {
      baseUrl: "http://localhost:8000/v1",
      apiKey: "omlx-secret",
      model: "whisper-large-v3-asr-fp16",
      language: "en",
    });

    expect(result.normalizedText).toBe("Hello from oMLX.");
    expect(result.skippedSilence).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/v1/audio/transcriptions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer omlx-secret");
    expect(init.body).toBeInstanceOf(FormData);
  });

  it("skips silent audio when all segments have high no_speech_prob", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          text: "Thanks for watching!",
          segments: [{ text: "Thanks for watching!", no_speech_prob: 0.94 }],
        }),
        { status: 200 },
      ),
    );

    const provider = new OmlxSttProvider(fetchMock as unknown as typeof fetch);
    const result = await provider.transcribe(wavPath, {
      baseUrl: "http://localhost:8000/v1",
      apiKey: "omlx-secret",
      model: "whisper-large-v3-asr-fp16",
      language: "en",
    });

    expect(result.skippedSilence).toBe(true);
    expect(result.normalizedText).toBe("");
  });

  it("omits language field when language is set to auto", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: "Hallo welt." }), { status: 200 }),
    );

    const provider = new OmlxSttProvider(fetchMock as unknown as typeof fetch);
    await provider.transcribe(wavPath, {
      baseUrl: "http://localhost:8000/v1",
      apiKey: "",
      model: "whisper-large-v3-asr-fp16",
      language: "auto",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const form = init.body as FormData;
    expect(form.get("language")).toBeNull();
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("splits /v1/models by model_type into STT vs cleanup lists", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { id: "whisper-large-v3-asr-fp16", model_type: "audio_stt" },
            { id: "Qwen4-35B-A3B-oQ4e-mtp", model_type: "vlm" },
          ],
        }),
        { status: 200 },
      ),
    );

    const provider = new OmlxSttProvider(fetchMock as unknown as typeof fetch);
    const catalog = await provider.listModels("http://localhost:8000/v1", "key");
    expect(catalog.sttModels.map((m) => m.id)).toEqual(["whisper-large-v3-asr-fp16"]);
    expect(catalog.cleanupModels.map((m) => m.id)).toEqual(["Qwen4-35B-A3B-oQ4e-mtp"]);
  });
});

describe("OpenRouterSttProvider", () => {
  let wavPath: string;

  beforeEach(async () => {
    wavPath = path.join(os.tmpdir(), `wl-or-test-${Date.now()}.wav`);
    await fs.writeFile(wavPath, Buffer.from("RIFFwav"));
  });

  afterEach(async () => {
    await fs.unlink(wavPath).catch(() => {});
  });

  it("posts JSON base64 input_audio without data: prefix and captures usage.cost", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          text: "Um, hello WhisperLoom.",
          usage: { seconds: 3, cost: 0.00025 },
        }),
        { status: 200 },
      ),
    );

    const provider = new OpenRouterSttProvider(fetchMock as unknown as typeof fetch);
    const result = await provider.transcribe(wavPath, {
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "or-secret",
      model: "mistralai/voxtral-mini-transcribe-3-1",
      language: "en",
    });

    expect(result.normalizedText).toBe("Um, hello WhisperLoom.");
    expect(result.costUsd).toBe(0.00025);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/audio/transcriptions");
    const parsedBody = JSON.parse(init.body as string);
    expect(parsedBody.input_audio.format).toBe("wav");
    expect(parsedBody.input_audio.data).toBe(Buffer.from("RIFFwav").toString("base64"));
    expect(parsedBody.input_audio.data.startsWith("data:")).toBe(false);
  });

  it("omits language field for OpenRouter when language is auto", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: "Bonjour." }), { status: 200 }),
    );

    const provider = new OpenRouterSttProvider(fetchMock as unknown as typeof fetch);
    await provider.transcribe(wavPath, {
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "or-secret",
      model: "mistralai/voxtral-mini-transcribe-3-1",
      language: "auto",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(init.body as string);
    expect("language" in parsedBody).toBe(false);
  });

  it("pins recommended cleanup models and includes extra OpenRouter chat models", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/audio/transcriptions/models")) {
        return new Response(JSON.stringify({ data: [{ id: "openai/whisper-large-v3-turbo", name: "Whisper Turbo" }] }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          data: [
            { id: "anthropic/claude-3.5-haiku", name: "Claude 3.5 Haiku" },
            { id: "google/gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite" },
            { id: "openai/gpt-4o-mini", name: "GPT-4o mini" },
            { id: "vendor/model:free", name: "Free model" },
          ],
        }),
        { status: 200 },
      );
    });

    const provider = new OpenRouterSttProvider(fetchMock as unknown as typeof fetch);
    const catalog = await provider.listModels("https://openrouter.ai/api/v1", "");
    expect(catalog.cleanupModels[0]?.id).toBe("google/gemini-2.5-flash-lite");
    expect(catalog.cleanupModels.some((m) => m.id === "anthropic/claude-3.5-haiku")).toBe(true);
    expect(catalog.cleanupModels.some((m) => m.id === "vendor/model:free")).toBe(false);
  });
});

describe("LlmCleanupProvider", () => {
  it("sends reasoning_effort=none and enable_thinking=false for local oMLX backend", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Hello. Let's test Whisper Loom at 4 PM.", reasoning_content: "ignored" } }],
        }),
        { status: 200 },
      ),
    );

    const cleanup = new LlmCleanupProvider(fetchMock as unknown as typeof fetch);
    const res = await cleanup.cleanup("Um, hello. Let's test at 3 PM, actually 4 PM.", {
      backend: "local",
      baseUrl: "http://localhost:8000/v1",
      apiKey: "omlx-key",
      model: "Qwen4-35B-A3B-oQ4e-mtp",
      systemPrompt: "Clean it.",
    });

    expect(res.fellBack).toBe(false);
    expect(res.text).toBe("Hello. Let's test Whisper Loom at 4 PM.");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.reasoning_effort).toBe("none");
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it("falls back to raw transcript on HTTP error or timeout", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 }));
    const cleanup = new LlmCleanupProvider(fetchMock as unknown as typeof fetch);
    const res = await cleanup.cleanup("Raw spoken words.", {
      backend: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "or-key",
      model: "google/gemini-2.5-flash-lite",
      systemPrompt: "Clean it.",
    });

    expect(res.fellBack).toBe(true);
    expect(res.text).toBe("Raw spoken words.");
  });

  it("warms up keyless local servers without requiring an API key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [] }), { status: 200 }));
    const cleanup = new LlmCleanupProvider(fetchMock as unknown as typeof fetch);

    await cleanup.warmUpLocal("http://localhost:11434/v1", "", "qwen2.5:7b");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:11434/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
