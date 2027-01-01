import { z } from "zod";

export const BackendKindSchema = z.enum(["local", "openrouter"]);
export type BackendKind = z.infer<typeof BackendKindSchema>;

export const CleanupPresetIdSchema = z.enum(["default", "concise", "formal", "custom"]);
export type CleanupPresetId = z.infer<typeof CleanupPresetIdSchema>;

export interface LanguageOption {
  code: string;
  label: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: "auto", label: "Auto-detect" },
  { code: "en", label: "English" },
  { code: "de", label: "German (Deutsch)" },
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "it", label: "Italian (Italiano)" },
  { code: "pt", label: "Portuguese (Português)" },
  { code: "nl", label: "Dutch (Nederlands)" },
  { code: "ja", label: "Japanese (日本語)" },
  { code: "ko", label: "Korean (한국어)" },
  { code: "zh", label: "Chinese (中文)" },
  { code: "hi", label: "Hindi (हिन्दी)" },
] as const;

export const SettingsSchema = z.object({
  backend: BackendKindSchema,
  language: z.string().min(2).max(12).default("en"),
  cleanupEnabled: z.boolean(),
  cleanupPreset: CleanupPresetIdSchema.default("default"),
  cleanupPrompt: z.string().min(1),
  restoreClipboard: z.boolean(),
  launchAtLogin: z.boolean().default(false),
  local: z.object({
    baseUrl: z.string().url(),
    sttModel: z.string().min(1),
    cleanupModel: z.string().min(1),
  }),
  openrouter: z.object({
    baseUrl: z.string().url(),
    sttModel: z.string().min(1),
    cleanupModel: z.string().min(1),
  }),
});

export type AppSettings = z.infer<typeof SettingsSchema>;

export interface PublicSettings extends AppSettings {
  hasLocalApiKey: boolean;
  hasOpenRouterApiKey: boolean;
}

export interface SettingsPatch {
  backend?: BackendKind;
  language?: string;
  cleanupEnabled?: boolean;
  cleanupPreset?: CleanupPresetId;
  cleanupPrompt?: string;
  restoreClipboard?: boolean;
  launchAtLogin?: boolean;
  local?: Partial<AppSettings["local"]>;
  openrouter?: Partial<AppSettings["openrouter"]>;
  localApiKey?: string;
  openrouterApiKey?: string;
}

export interface DraftConnectionInput {
  backend: BackendKind;
  baseUrl?: string;
  apiKey?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  macosMajorVersion: number | null;
}

export type DictationStatus =
  | "idle"
  | "recording"
  | "transcribing"
  | "cleaning"
  | "pasting"
  | "done"
  | "cancelled"
  | "error";

export interface PillStatePayload {
  status: DictationStatus;
  rms?: number;
  message?: string;
  backend?: BackendKind;
  startedAt?: number;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  backend: BackendKind;
  sttModel: string;
  cleanupModel?: string;
  cleanupStatus?: "polished" | "raw" | "fallback";
  cleanupError?: string;
  rawText: string;
  finalText: string;
  durationMs: number;
  latencyMs: number;
  costUsd?: number;
}

export interface PermissionStatus {
  accessibility: boolean;
  microphone: "granted" | "denied" | "not_determined";
}

export interface ModelOption {
  id: string;
  name: string;
}

export interface ModelCatalog {
  sttModels: ModelOption[];
  cleanupModels: ModelOption[];
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export type HelperEvent =
  | { event: "ready" }
  | { event: "pong" }
  | { event: "fn_down"; ts: number }
  | { event: "fn_up"; wavPath: string; durationMs: number }
  | { event: "cancel"; reason: "esc" | "combo_key" | "too_short" }
  | { event: "level"; rms: number }
  | { event: "permissions"; accessibility: boolean; microphone: PermissionStatus["microphone"] }
  | { event: "paste_done"; ok: boolean; error?: string }
  | { event: "error"; message: string };

export type HelperCommand =
  | { cmd: "ping" }
  | { cmd: "check_permissions" }
  | { cmd: "paste"; text: string; restoreClipboard: boolean }
  | { cmd: "cancel_recording" };

export const IPC_CHANNELS = {
  PILL_STATE: "pill:state",
  SETTINGS_GET: "settings:get",
  SETTINGS_UPDATE: "settings:update",
  SETTINGS_CLEAR_KEY: "settings:clear-key",
  MODELS_LIST: "models:list",
  CONNECTION_TEST: "connection:test",
  PERMISSIONS_CHECK: "permissions:check",
  PERMISSIONS_REQUEST_ACCESSIBILITY: "permissions:request-accessibility",
  PERMISSIONS_REQUEST_MICROPHONE: "permissions:request-microphone",
  SETTINGS_OPEN_KEYBOARD: "settings:open-keyboard",
  HISTORY_LIST: "history:list",
  HISTORY_UPDATED: "history:updated",
  HISTORY_COPY: "history:copy",
  HISTORY_DELETE: "history:delete",
  HISTORY_CLEAR: "history:clear",
  DICTATION_CANCEL: "dictation:cancel",
  APP_INFO: "app:info",
} as const;
