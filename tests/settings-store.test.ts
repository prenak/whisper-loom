import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getPath: () => os.tmpdir() },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s, "utf8"),
    decryptString: (b: Buffer) => b.toString("utf8"),
  },
}));

import { SettingsStore } from "../src/main/settings-store";
import type { HistoryItem } from "../src/shared/types";

function makeHistoryItem(id: string): HistoryItem {
  return {
    id,
    timestamp: Date.now(),
    backend: "local",
    sttModel: "whisper-large-v3-asr-fp16",
    cleanupStatus: "polished",
    rawText: `raw ${id}`,
    finalText: `final ${id}`,
    durationMs: 1000,
    latencyMs: 500,
  };
}

describe("SettingsStore", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wl-store-test-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("migrates legacy config files missing cleanupPreset and launchAtLogin", () => {
    const legacy = {
      settings: {
        backend: "openrouter",
        language: "en",
        cleanupEnabled: false,
        cleanupPrompt: "Custom prompt.",
        restoreClipboard: false,
        local: {
          baseUrl: "http://localhost:9000/v1",
          sttModel: "custom-stt",
          cleanupModel: "custom-llm",
        },
        openrouter: {
          baseUrl: "https://openrouter.ai/api/v1",
          sttModel: "openai/whisper-large-v3-turbo",
          cleanupModel: "google/gemini-2.5-flash-lite",
        },
      },
      secrets: {},
      history: [],
    };
    fs.writeFileSync(path.join(tempDir, "whisper-loom-config.json"), JSON.stringify(legacy));

    const store = new SettingsStore(tempDir);
    const s = store.getSettings();
    expect(s.backend).toBe("openrouter");
    expect(s.cleanupEnabled).toBe(false);
    expect(s.local.baseUrl).toBe("http://localhost:9000/v1");
    expect(s.cleanupPreset).toBe("default");
    expect(s.launchAtLogin).toBe(false);
  });

  it("caps history at 50 items and supports delete and clear", () => {
    const store = new SettingsStore(tempDir);
    for (let i = 1; i <= 55; i++) {
      store.addHistory(makeHistoryItem(`item-${i}`));
    }

    const all = store.getHistory();
    expect(all).toHaveLength(50);
    expect(all[0]?.id).toBe("item-55");
    expect(all[49]?.id).toBe("item-6");

    const afterDelete = store.deleteHistoryItem("item-55");
    expect(afterDelete).toHaveLength(49);
    expect(afterDelete[0]?.id).toBe("item-54");

    const afterClear = store.clearHistory();
    expect(afterClear).toHaveLength(0);
    expect(store.getHistory()).toHaveLength(0);
  });

  it("saves and clears API keys per backend", () => {
    const origLocal = process.env.OMLX_API_KEY;
    const origOr = process.env.OPENROUTER_API_KEY;
    delete process.env.OMLX_API_KEY;
    delete process.env.OPENROUTER_API_KEY;

    try {
      const store = new SettingsStore(tempDir);
      store.update({ localApiKey: "local-secret", openrouterApiKey: "or-secret" });
      expect(store.getPublicSettings().hasLocalApiKey).toBe(true);
      expect(store.getPublicSettings().hasOpenRouterApiKey).toBe(true);
      expect(store.getApiKey("local")).toBe("local-secret");

      store.clearApiKey("local");
      expect(store.getPublicSettings().hasLocalApiKey).toBe(false);
      expect(store.getPublicSettings().hasOpenRouterApiKey).toBe(true);
    } finally {
      if (origLocal !== undefined) process.env.OMLX_API_KEY = origLocal;
      if (origOr !== undefined) process.env.OPENROUTER_API_KEY = origOr;
    }
  });
});
