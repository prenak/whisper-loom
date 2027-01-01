import "dotenv/config";
import path from "node:path";
import { app, clipboard, ipcMain, shell, systemPreferences, type BrowserWindow } from "electron";
import {
  IPC_CHANNELS,
  type AppInfo,
  type BackendKind,
  type DraftConnectionInput,
  type HistoryItem,
  type PermissionStatus,
  type SettingsPatch,
} from "../shared/types";
import { HelperBridge } from "./helper-bridge";
import { DictationOrchestrator } from "./orchestrator";
import { LlmCleanupProvider } from "./providers/llm-cleanup";
import { OmlxSttProvider } from "./providers/omlx-stt";
import { OpenRouterSttProvider } from "./providers/openrouter-stt";
import { SettingsStore } from "./settings-store";
import { AppTray } from "./tray";
import { createPillWindow, createSettingsWindow, positionAndShowPill } from "./windows";

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let pillWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let tray: AppTray | null = null;
let helper: HelperBridge | null = null;
let orchestrator: DictationOrchestrator | null = null;
let isQuitting = false;

function resolveHelperPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "whisper-loom-helper");
  }
  return path.resolve(__dirname, "../../native/macos-helper/whisper-loom-helper");
}

function showSettingsWindow(): void {
  if (!settingsWindow || settingsWindow.isDestroyed()) return;
  if (settingsWindow.isMinimized()) {
    settingsWindow.restore();
  }
  app.focus({ steal: true });
  settingsWindow.show();
  settingsWindow.focus();
}

app.on("second-instance", () => {
  showSettingsWindow();
});

app.on("activate", () => {
  showSettingsWindow();
});

function getMacosMajorVersion(): number | null {
  if (process.platform !== "darwin") return null;
  try {
    const versionStr = process.getSystemVersion();
    const major = Number.parseInt(versionStr.split(".")[0] ?? "", 10);
    return Number.isFinite(major) ? major : null;
  } catch {
    return null;
  }
}

function broadcastHistory(history: HistoryItem[]): void {
  tray?.refresh();
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send(IPC_CHANNELS.HISTORY_UPDATED, history);
  }
}

app.whenReady().then(() => {
  const store = new SettingsStore();
  const omlxProvider = new OmlxSttProvider();
  const openRouterProvider = new OpenRouterSttProvider();
  const cleanupProvider = new LlmCleanupProvider();

  const preloadPath = path.resolve(__dirname, "../preload/index.js");
  const rendererRoot = path.resolve(__dirname, "../renderer");

  pillWindow = createPillWindow(preloadPath, rendererRoot);
  settingsWindow = createSettingsWindow(preloadPath, rendererRoot, () => isQuitting);

  const getSttProvider = (backend: BackendKind) =>
    backend === "local" ? omlxProvider : openRouterProvider;

  const triggerWarmUpIfLocal = () => {
    const s = store.getSettings();
    if (s.backend === "local" && s.cleanupEnabled) {
      const apiKey = store.getApiKey("local");
      void cleanupProvider.warmUpLocal(s.local.baseUrl, apiKey, s.local.cleanupModel);
    }
  };

  const resolveConnectionTarget = (input: BackendKind | DraftConnectionInput) => {
    const settings = store.getSettings();
    const backend: BackendKind = typeof input === "string" ? input : input.backend;
    const savedBaseUrl = backend === "local" ? settings.local.baseUrl : settings.openrouter.baseUrl;
    const draftBaseUrl = typeof input === "string" ? undefined : input.baseUrl?.trim();
    const draftApiKey = typeof input === "string" ? undefined : input.apiKey?.trim();
    return {
      backend,
      baseUrl: draftBaseUrl || savedBaseUrl,
      apiKey: draftApiKey || store.getApiKey(backend),
    };
  };

  helper = new HelperBridge(resolveHelperPath());

  orchestrator = new DictationOrchestrator({
    getSettings: () => store.getSettings(),
    getApiKey: (backend) => store.getApiKey(backend),
    getSttProvider,
    cleanupProvider,
    pasteText: (text, restoreClipboard) =>
      helper ? helper.paste(text, restoreClipboard) : Promise.resolve({ ok: false, error: "Helper unavailable" }),
    cancelHelperRecording: () => helper?.cancelRecording(),
    onStateChange: (payload) => {
      tray?.setStatus(payload.status);
      if (pillWindow && !pillWindow.isDestroyed()) {
        pillWindow.webContents.send(IPC_CHANNELS.PILL_STATE, payload);
        if (payload.status === "idle") {
          pillWindow.hide();
        } else {
          positionAndShowPill(pillWindow);
        }
      }
    },
    onHistoryAdded: (item) => {
      const updated = store.addHistory(item);
      broadcastHistory(updated);
    },
  });

  helper.on("event", (ev) => {
    void orchestrator?.handleHelperEvent(ev);
  });

  helper.on("error", (err) => {
    console.error("[whisper-loom-helper] error:", err.message);
  });

  helper.start();

  tray = new AppTray({
    getSettings: () => store.getSettings(),
    getLatestHistory: () => store.getHistory()[0],
    onCopyLatest: (text) => {
      clipboard.writeText(text);
    },
    onSelectBackend: (backend) => {
      store.update({ backend });
      tray?.refresh();
      if (backend === "local") {
        triggerWarmUpIfLocal();
      }
    },
    onToggleCleanup: (cleanupEnabled) => {
      store.update({ cleanupEnabled });
      tray?.refresh();
    },
    onOpenSettings: () => showSettingsWindow(),
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });

  // Sync launch-at-login setting safely on launch (only in packaged builds to avoid adding Electron dev binary)
  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: store.getSettings().launchAtLogin });
    } catch {
      // Ignore unsupported OS errors
    }
  }

  // IPC Handlers
  ipcMain.handle(IPC_CHANNELS.APP_INFO, (): AppInfo => ({
    version: app.getVersion(),
    platform: process.platform,
    macosMajorVersion: getMacosMajorVersion(),
  }));

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => store.getPublicSettings());

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_event, patch: SettingsPatch) => {
    const updated = store.update(patch);
    tray?.refresh();
    if (patch.launchAtLogin !== undefined) {
      try {
        app.setLoginItemSettings({ openAtLogin: updated.launchAtLogin });
      } catch {
        // Ignore if login items cannot be modified in this environment
      }
    }
    if (patch.backend === "local" || patch.local?.cleanupModel || patch.local?.baseUrl) {
      triggerWarmUpIfLocal();
    }
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_CLEAR_KEY, (_event, backend: BackendKind) => {
    return store.clearApiKey(backend);
  });

  ipcMain.handle(IPC_CHANNELS.MODELS_LIST, async (_event, input: BackendKind | DraftConnectionInput) => {
    const { backend, baseUrl, apiKey } = resolveConnectionTarget(input);
    return getSttProvider(backend).listModels(baseUrl, apiKey);
  });

  ipcMain.handle(IPC_CHANNELS.CONNECTION_TEST, async (_event, input: BackendKind | DraftConnectionInput) => {
    const { backend, baseUrl, apiKey } = resolveConnectionTarget(input);
    return getSttProvider(backend).testConnection(baseUrl, apiKey);
  });

  let lastAccessibilityGranted = false;

  const getPermissions = async (): Promise<PermissionStatus> => {
    const electronMic = systemPreferences.getMediaAccessStatus("microphone");
    const electronAcc = systemPreferences.isTrustedAccessibilityClient(false);
    const helperPerms = helper
      ? await helper.checkPermissions()
      : { accessibility: false, microphone: "not_determined" as const };

    const accessibility = electronAcc || helperPerms.accessibility;
    const microphone: PermissionStatus["microphone"] =
      electronMic === "granted" || helperPerms.microphone === "granted"
        ? "granted"
        : electronMic === "denied" || electronMic === "restricted" || helperPerms.microphone === "denied"
          ? "denied"
          : "not_determined";

    // If Accessibility was just granted while running, restart the Swift helper so CGEventTap attaches immediately
    if (accessibility && !lastAccessibilityGranted && helper) {
      lastAccessibilityGranted = true;
      helper.stop();
      helper.start();
    } else if (accessibility) {
      lastAccessibilityGranted = true;
    }

    return { accessibility, microphone };
  };

  ipcMain.handle(IPC_CHANNELS.PERMISSIONS_CHECK, () => getPermissions());

  ipcMain.handle(IPC_CHANNELS.PERMISSIONS_REQUEST_ACCESSIBILITY, async () => {
    systemPreferences.isTrustedAccessibilityClient(true);
    await shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
    );
    return getPermissions();
  });

  ipcMain.handle(IPC_CHANNELS.PERMISSIONS_REQUEST_MICROPHONE, async () => {
    const status = systemPreferences.getMediaAccessStatus("microphone");
    if (status === "not-determined") {
      await systemPreferences.askForMediaAccess("microphone");
    } else if (status !== "granted") {
      await shell.openExternal(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
      );
    }
    return getPermissions();
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_OPEN_KEYBOARD, async () => {
    await shell.openExternal("x-apple.systempreferences:com.apple.Keyboard-Settings.extension");
  });

  ipcMain.handle(IPC_CHANNELS.HISTORY_LIST, () => store.getHistory());

  ipcMain.handle(IPC_CHANNELS.HISTORY_COPY, (_event, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle(IPC_CHANNELS.HISTORY_DELETE, (_event, id: string) => {
    const updated = store.deleteHistoryItem(id);
    broadcastHistory(updated);
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.HISTORY_CLEAR, () => {
    const updated = store.clearHistory();
    broadcastHistory(updated);
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.DICTATION_CANCEL, () => {
    orchestrator?.cancelActive();
  });

  // Warm up local cleanup model in background so first dictation is fast
  triggerWarmUpIfLocal();

  console.log("[whisper-loom] Running in macOS menu bar. Hold Fn to dictate, Esc to cancel.");

  // Open the window on manual launch or when permissions aren't granted yet.
  let wasOpenedAtLogin = false;
  try {
    wasOpenedAtLogin = app.getLoginItemSettings().wasOpenedAtLogin;
  } catch {
    wasOpenedAtLogin = false;
  }

  void getPermissions().then((perms) => {
    if (!wasOpenedAtLogin || !perms.accessibility || perms.microphone !== "granted") {
      showSettingsWindow();
    }
  });
});

app.on("before-quit", () => {
  isQuitting = true;
  orchestrator?.dispose();
  helper?.stop();
  tray?.destroy();
});

app.on("window-all-closed", () => {
  // Menu bar app stays alive when Settings window closes
});
