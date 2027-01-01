import type { AppSettings, CleanupPresetId } from "./types";

export const DEFAULT_CLEANUP_PROMPT =
  "You are a dictation post-processor. Clean up the user's raw speech-to-text transcript: remove filler words (um, uh, ah, like, you know), resolve spoken self-corrections, and fix punctuation and capitalization. Preserve meaning and wording faithfully without dropping phrases. Output ONLY the cleaned text with no explanations or quotes.";

export interface CleanupPresetSpec {
  label: string;
  description: string;
  prompt: string;
}

export const CLEANUP_PRESETS: Record<Exclude<CleanupPresetId, "custom">, CleanupPresetSpec> = {
  default: {
    label: "Faithful Clean",
    description: "Remove filler words, fix self-corrections, punctuation, and casing while keeping your phrasing.",
    prompt: DEFAULT_CLEANUP_PROMPT,
  },
  concise: {
    label: "Concise",
    description: "Tighten verbose phrasing and repetition while preserving all facts and intent.",
    prompt:
      "You are a dictation post-processor. Clean up the raw speech-to-text transcript by removing filler words, resolving self-corrections, fixing punctuation and capitalization, and tightening verbose phrasing or repetition into crisp, concise sentences. Preserve every fact, name, number, and core meaning. Output ONLY the cleaned text with no explanations or quotes.",
  },
  formal: {
    label: "Professional",
    description: "Polish casual speech into clear, well-structured prose suitable for emails and documents.",
    prompt:
      "You are a dictation post-processor. Transform the raw speech-to-text transcript into clear, polite, well-structured professional prose suitable for emails or documents. Remove filler words, resolve self-corrections, and refine grammar and punctuation without inventing details or changing intent. Output ONLY the polished text with no explanations or quotes.",
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  backend: "local",
  language: "en",
  cleanupEnabled: true,
  cleanupPreset: "default",
  cleanupPrompt: DEFAULT_CLEANUP_PROMPT,
  restoreClipboard: true,
  launchAtLogin: false,
  local: {
    baseUrl: "http://localhost:8000/v1",
    sttModel: "whisper-large-v3-asr-fp16",
    cleanupModel: "Qwen4-35B-A3B-oQ4e-mtp",
  },
  openrouter: {
    baseUrl: "https://openrouter.ai/api/v1",
    sttModel: "mistralai/voxtral-mini-transcribe-3-1",
    cleanupModel: "google/gemini-2.5-flash-lite",
  },
};

export const LOCAL_CLEANUP_EXTRA_BODY = {
  reasoning_effort: "none",
  chat_template_kwargs: { enable_thinking: false },
} as const;

export const TIMINGS = {
  MIN_HOLD_MS: 200,
  CLEANUP_TIMEOUT_MS: 8000,
  LOCAL_CLEANUP_TIMEOUT_MS: 15000,
  OPENROUTER_CLEANUP_TIMEOUT_MS: 8000,
  STT_TIMEOUT_MS: 30000,
  PILL_DONE_HIDE_MS: 650,
  PILL_ERROR_HIDE_MS: 2000,
} as const;
