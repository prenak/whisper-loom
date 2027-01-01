import { contextBridge, ipcRenderer } from "electron";
import type {
  AppInfo,
  BackendKind,
  ConnectionTestResult,
  DraftConnectionInput,
  HistoryItem,
  ModelCatalog,
  PermissionStatus,
  PillStatePayload,
  PublicSettings,
  SettingsPatch,
} from "../shared/types";

// NOTE: Preload runs with `sandbox: true`, so it must NOT `require()` local files at runtime.
// Keep channel literals inline and only use `import type`.

export interface WhisperLoomApi {
  onPillState: (cb: (payload: PillStatePayload) => void) => () => void;
  onHistoryUpdated: (cb: (items: HistoryItem[]) => void) => () => void;
  getAppInfo: () => Promise<AppInfo>;
  getSettings: () => Promise<PublicSettings>;
  updateSettings: (patch: SettingsPatch) => Promise<PublicSettings>;
  clearApiKey: (backend: BackendKind) => Promise<PublicSettings>;
  listModels: (input: BackendKind | DraftConnectionInput) => Promise<ModelCatalog>;
  testConnection: (input: BackendKind | DraftConnectionInput) => Promise<ConnectionTestResult>;
  checkPermissions: () => Promise<PermissionStatus>;
  requestAccessibilityPermission: () => Promise<PermissionStatus>;
  requestMicrophonePermission: () => Promise<PermissionStatus>;
  openKeyboardSettings: () => Promise<void>;
  getHistory: () => Promise<HistoryItem[]>;
  copyHistoryText: (text: string) => Promise<void>;
  deleteHistoryItem: (id: string) => Promise<HistoryItem[]>;
  clearHistory: () => Promise<HistoryItem[]>;
  cancelDictation: () => Promise<void>;
}

const api: WhisperLoomApi = {
  onPillState: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PillStatePayload) => cb(payload);
    ipcRenderer.on("pill:state", listener);
    return () => ipcRenderer.removeListener("pill:state", listener);
  },
  onHistoryUpdated: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, items: HistoryItem[]) => cb(items);
    ipcRenderer.on("history:updated", listener);
    return () => ipcRenderer.removeListener("history:updated", listener);
  },
  getAppInfo: () => ipcRenderer.invoke("app:info"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  clearApiKey: (backend) => ipcRenderer.invoke("settings:clear-key", backend),
  listModels: (input) => ipcRenderer.invoke("models:list", input),
  testConnection: (input) => ipcRenderer.invoke("connection:test", input),
  checkPermissions: () => ipcRenderer.invoke("permissions:check"),
  requestAccessibilityPermission: () => ipcRenderer.invoke("permissions:request-accessibility"),
  requestMicrophonePermission: () => ipcRenderer.invoke("permissions:request-microphone"),
  openKeyboardSettings: () => ipcRenderer.invoke("settings:open-keyboard"),
  getHistory: () => ipcRenderer.invoke("history:list"),
  copyHistoryText: (text) => ipcRenderer.invoke("history:copy", text),
  deleteHistoryItem: (id) => ipcRenderer.invoke("history:delete", id),
  clearHistory: () => ipcRenderer.invoke("history:clear"),
  cancelDictation: () => ipcRenderer.invoke("dictation:cancel"),
};

contextBridge.exposeInMainWorld("whisperLoom", api);
