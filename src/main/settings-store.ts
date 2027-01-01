import fs from "node:fs";
import path from "node:path";
import { app, safeStorage } from "electron";
import { DEFAULT_SETTINGS } from "../shared/defaults";
import {
  SettingsSchema,
  type AppSettings,
  type BackendKind,
  type HistoryItem,
  type PublicSettings,
  type SettingsPatch,
} from "../shared/types";

interface StoredSecrets {
  localApiKeyEnc?: string;
  openrouterApiKeyEnc?: string;
}

interface PersistedFile {
  settings: Partial<AppSettings>;
  secrets: StoredSecrets;
  history: HistoryItem[];
}

const MAX_HISTORY = 50;

export class SettingsStore {
  private settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
  private secrets: StoredSecrets = {};
  private history: HistoryItem[] = [];
  private readonly filePath: string;

  constructor(userDataDir?: string) {
    const baseDir = userDataDir ?? app.getPath("userData");
    this.filePath = path.join(baseDir, "whisper-loom-config.json");
    this.load();
  }

  getSettings(): AppSettings {
    return structuredClone(this.settings);
  }

  getPublicSettings(): PublicSettings {
    return {
      ...this.getSettings(),
      hasLocalApiKey: this.getApiKey("local").length > 0,
      hasOpenRouterApiKey: this.getApiKey("openrouter").length > 0,
    };
  }

  getApiKey(backend: BackendKind): string {
    const enc = backend === "local" ? this.secrets.localApiKeyEnc : this.secrets.openrouterApiKeyEnc;
    if (enc) {
      const decrypted = this.decrypt(enc);
      if (decrypted) return decrypted;
    }
    if (backend === "local") {
      return process.env.OMLX_API_KEY?.trim() ?? "";
    }
    return process.env.OPENROUTER_API_KEY?.trim() ?? "";
  }

  update(patch: SettingsPatch): PublicSettings {
    const merged: AppSettings = {
      ...this.settings,
      ...(patch.backend !== undefined ? { backend: patch.backend } : {}),
      ...(patch.language !== undefined ? { language: patch.language } : {}),
      ...(patch.cleanupEnabled !== undefined ? { cleanupEnabled: patch.cleanupEnabled } : {}),
      ...(patch.cleanupPreset !== undefined ? { cleanupPreset: patch.cleanupPreset } : {}),
      ...(patch.cleanupPrompt !== undefined ? { cleanupPrompt: patch.cleanupPrompt } : {}),
      ...(patch.restoreClipboard !== undefined ? { restoreClipboard: patch.restoreClipboard } : {}),
      ...(patch.launchAtLogin !== undefined ? { launchAtLogin: patch.launchAtLogin } : {}),
      local: {
        ...this.settings.local,
        ...(patch.local ?? {}),
      },
      openrouter: {
        ...this.settings.openrouter,
        ...(patch.openrouter ?? {}),
      },
    };

    const parsed = SettingsSchema.parse(merged);
    this.settings = parsed;

    if (patch.localApiKey !== undefined) {
      this.secrets.localApiKeyEnc = patch.localApiKey.trim()
        ? this.encrypt(patch.localApiKey.trim())
        : undefined;
    }
    if (patch.openrouterApiKey !== undefined) {
      this.secrets.openrouterApiKeyEnc = patch.openrouterApiKey.trim()
        ? this.encrypt(patch.openrouterApiKey.trim())
        : undefined;
    }

    this.save();
    return this.getPublicSettings();
  }

  clearApiKey(backend: BackendKind): PublicSettings {
    if (backend === "local") {
      this.secrets.localApiKeyEnc = undefined;
    } else {
      this.secrets.openrouterApiKeyEnc = undefined;
    }
    this.save();
    return this.getPublicSettings();
  }

  getHistory(): HistoryItem[] {
    return [...this.history];
  }

  addHistory(item: HistoryItem): HistoryItem[] {
    this.history = [item, ...this.history].slice(0, MAX_HISTORY);
    this.save();
    return this.getHistory();
  }

  deleteHistoryItem(id: string): HistoryItem[] {
    this.history = this.history.filter((item) => item.id !== id);
    this.save();
    return this.getHistory();
  }

  clearHistory(): HistoryItem[] {
    this.history = [];
    this.save();
    return [];
  }

  private encrypt(plain: string): string {
    if (safeStorage.isEncryptionAvailable()) {
      return `enc:${safeStorage.encryptString(plain).toString("base64")}`;
    }
    return `b64:${Buffer.from(plain, "utf8").toString("base64")}`;
  }

  private decrypt(stored: string): string {
    try {
      if (stored.startsWith("enc:") && safeStorage.isEncryptionAvailable()) {
        return safeStorage.decryptString(Buffer.from(stored.slice(4), "base64"));
      }
      if (stored.startsWith("b64:")) {
        return Buffer.from(stored.slice(4), "base64").toString("utf8");
      }
    } catch {
      return "";
    }
    return "";
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.filePath)) {
        if (process.env.OMLX_BASE_URL?.trim()) {
          this.settings.local.baseUrl = process.env.OMLX_BASE_URL.trim();
        }
        return;
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8")) as Partial<PersistedFile>;
      if (raw.settings && typeof raw.settings === "object") {
        const merged = {
          ...DEFAULT_SETTINGS,
          ...raw.settings,
          local: {
            ...DEFAULT_SETTINGS.local,
            ...(raw.settings.local ?? {}),
          },
          openrouter: {
            ...DEFAULT_SETTINGS.openrouter,
            ...(raw.settings.openrouter ?? {}),
          },
        };
        const result = SettingsSchema.safeParse(merged);
        if (result.success) {
          this.settings = result.data;
        }
      }
      if (raw.secrets) {
        this.secrets = raw.secrets;
      }
      if (Array.isArray(raw.history)) {
        this.history = raw.history.slice(0, MAX_HISTORY);
      }
    } catch {
      this.settings = structuredClone(DEFAULT_SETTINGS);
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const payload: PersistedFile = {
        settings: this.settings,
        secrets: this.secrets,
        history: this.history,
      };
      fs.writeFileSync(this.filePath, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch {
      // Non-fatal persistence error
    }
  }
}
