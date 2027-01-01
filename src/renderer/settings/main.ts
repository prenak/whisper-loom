import { CLEANUP_PRESETS } from "../../shared/defaults";
import {
  SUPPORTED_LANGUAGES,
  type AppInfo,
  type BackendKind,
  type CleanupPresetId,
  type HistoryItem,
  type ModelOption,
  type PermissionStatus,
  type PublicSettings,
  type SettingsPatch,
} from "../../shared/types";

type TabId = "overview" | "providers" | "dictation" | "history" | "permissions";

const CUSTOM_OPTION_VALUE = "__custom__";

const TAB_META: Record<TabId, { title: string; subtitle: string }> = {
  overview: { title: "Overview", subtitle: "Quick controls and live dictation playground" },
  providers: { title: "Providers", subtitle: "Choose your local or cloud speech and cleanup models" },
  dictation: { title: "Dictation", subtitle: "Language, AI cleanup style, clipboard, and startup behavior" },
  history: { title: "History", subtitle: "Search, compare raw vs. polished output, and copy recent dictations" },
  permissions: { title: "Permissions", subtitle: "Required macOS access for global Fn dictation and auto-paste" },
};

const DEFAULT_OR_STT_MODELS: ModelOption[] = [
  { id: "mistralai/voxtral-mini-transcribe-3-1", name: "Mistral: Voxtral Mini Transcribe 3.1" },
  { id: "openai/whisper-large-v3-turbo", name: "OpenAI: Whisper Large V3 Turbo" },
  { id: "openai/whisper-large-v3", name: "OpenAI: Whisper Large V3" },
  { id: "mistralai/voxtral-small-transcribe-3-1", name: "Mistral: Voxtral Small Transcribe 3.1" },
  { id: "openai/whisper-1", name: "OpenAI: Whisper-1" },
];

const DEFAULT_OR_CLEANUP_MODELS: ModelOption[] = [
  { id: "google/gemini-2.5-flash-lite", name: "Google: Gemini 2.5 Flash Lite" },
  { id: "mistralai/mistral-small-3.2-24b-instruct", name: "Mistral: Mistral Small 3.2 24B" },
  { id: "openai/gpt-4o-mini", name: "OpenAI: GPT-4o mini" },
];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// Navigation
const navTabs = Array.from(document.querySelectorAll<HTMLButtonElement>(".nav-item[data-tab]"));
const panels = Array.from(document.querySelectorAll<HTMLElement>(".panel[role='tabpanel']"));
const viewTitle = $("view-title");
const viewSubtitle = $("view-subtitle");
const navHistoryCount = $("nav-history-count");
const navPermDot = $("nav-perm-dot");
const sidebarEngineLabel = $("sidebar-engine-label");
const appVersionEl = $("app-version");

// Overview
const setupBanner = $("setup-banner");
const setupBannerTitle = $("setup-banner-title");
const setupBannerDesc = $("setup-banner-desc");
const setupBannerCta = $<HTMLButtonElement>("setup-banner-cta");
const overviewLocalCard = $<HTMLButtonElement>("overview-local-card");
const overviewOrCard = $<HTMLButtonElement>("overview-or-card");
const overviewCleanupToggle = $<HTMLInputElement>("overview-cleanup-toggle");
const overviewClipboardToggle = $<HTMLInputElement>("overview-clipboard-toggle");
const playgroundInput = $<HTMLTextAreaElement>("playground-input");
const statCount = $("stat-count");
const statLatency = $("stat-latency");
const statCleanup = $("stat-cleanup");
const overviewRecentList = $("overview-recent-list");

// Providers
const provLocalCard = $<HTMLButtonElement>("prov-local-card");
const provOrCard = $<HTMLButtonElement>("prov-or-card");
const localFields = $("local-fields");
const openRouterFields = $("openrouter-fields");
const connStatus = $("conn-status");
const localBaseUrl = $<HTMLInputElement>("local-base-url");
const localApiKey = $<HTMLInputElement>("local-api-key");
const localKeyBadge = $("local-key-badge");
const clearLocalKeyBtn = $<HTMLButtonElement>("clear-local-key");
const localSttSelect = $<HTMLSelectElement>("local-stt-model");
const localSttCustom = $<HTMLInputElement>("local-stt-custom");
const localCleanupSelect = $<HTMLSelectElement>("local-cleanup-model");
const localCleanupCustom = $<HTMLInputElement>("local-cleanup-custom");

const orApiKey = $<HTMLInputElement>("or-api-key");
const orKeyBadge = $("or-key-badge");
const clearOrKeyBtn = $<HTMLButtonElement>("clear-or-key");
const orSttSelect = $<HTMLSelectElement>("or-stt-model");
const orSttCustom = $<HTMLInputElement>("or-stt-custom");
const orCleanupSelect = $<HTMLSelectElement>("or-cleanup-model");
const orCleanupCustom = $<HTMLInputElement>("or-cleanup-custom");

// Dictation
const languageSelect = $<HTMLSelectElement>("language-select");
const cleanupEnabled = $<HTMLInputElement>("cleanup-enabled");
const cleanupControls = $("cleanup-controls");
const presetButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".seg-btn[data-preset]"));
const presetDesc = $("preset-desc");
const cleanupPrompt = $<HTMLTextAreaElement>("cleanup-prompt");
const restoreClipboard = $<HTMLInputElement>("restore-clipboard");
const launchAtLogin = $<HTMLInputElement>("launch-at-login");

// History
const historySearch = $<HTMLInputElement>("history-search");
const clearHistoryBtn = $<HTMLButtonElement>("clear-history");
const historyList = $("history-list");

// Permissions
const permAccTitle = $("perm-acc-title");
const permAccDesc = $("perm-acc-desc");
const permAccessibility = $("perm-accessibility");
const permMicrophone = $("perm-microphone");
const grantAccessibilityBtn = $<HTMLButtonElement>("grant-accessibility");
const grantMicrophoneBtn = $<HTMLButtonElement>("grant-microphone");

// Toast
const toastEl = $("toast");

// State
let currentTab: TabId = "overview";
let currentSettings: PublicSettings | null = null;
let currentHistory: HistoryItem[] = [];
let currentPerms: PermissionStatus = { accessibility: false, microphone: "not_determined" };
let appInfo: AppInfo | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let clearConfirmTimer: ReturnType<typeof setTimeout> | null = null;
let clearArmed = false;
let permPollTimer: ReturnType<typeof setInterval> | null = null;

// ================= Helpers =================

function showToast(message: string, isError = false): void {
  if (toastTimer) clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.className = `toast visible${isError ? " err" : ""}`;
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("visible");
  }, 2200);
}

function setConnStatus(message: string, kind: "info" | "ok" | "err" = "info"): void {
  if (!message) {
    connStatus.className = "status-bar hidden";
    connStatus.textContent = "";
    return;
  }
  connStatus.textContent = message;
  connStatus.className = `status-bar${kind === "info" ? "" : ` ${kind}`}`;
}

function switchTab(tab: TabId): void {
  currentTab = tab;
  const meta = TAB_META[tab];
  viewTitle.textContent = meta.title;
  viewSubtitle.textContent = meta.subtitle;

  for (const btn of navTabs) {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  }
  for (const panel of panels) {
    const active = panel.id === `panel-${tab}`;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  }
}

function populateLanguages(selected: string): void {
  languageSelect.innerHTML = "";
  for (const lang of SUPPORTED_LANGUAGES) {
    const opt = document.createElement("option");
    opt.value = lang.code;
    opt.textContent = lang.label;
    if (lang.code === selected) opt.selected = true;
    languageSelect.appendChild(opt);
  }
}

function populateSelectWithCustom(
  select: HTMLSelectElement,
  customInput: HTMLInputElement,
  options: ModelOption[],
  selectedId: string,
): void {
  const seen = new Set<string>();
  const finalOptions: ModelOption[] = [];
  for (const opt of options) {
    if (!seen.has(opt.id)) {
      seen.add(opt.id);
      finalOptions.push(opt);
    }
  }
  if (selectedId && !seen.has(selectedId)) {
    finalOptions.unshift({ id: selectedId, name: selectedId });
  }

  select.innerHTML = "";
  for (const opt of finalOptions) {
    const el = document.createElement("option");
    el.value = opt.id;
    el.textContent = opt.name === opt.id ? opt.id : `${opt.name} (${opt.id})`;
    if (opt.id === selectedId) el.selected = true;
    select.appendChild(el);
  }

  const customOpt = document.createElement("option");
  customOpt.value = CUSTOM_OPTION_VALUE;
  customOpt.textContent = "Custom model ID…";
  select.appendChild(customOpt);

  customInput.classList.add("hidden");
  customInput.value = "";
}

function renderKeyBadges(s: PublicSettings): void {
  if (s.hasLocalApiKey) {
    localKeyBadge.textContent = "Stored in Keychain";
    localKeyBadge.className = "badge-pill ok";
    clearLocalKeyBtn.classList.remove("hidden");
  } else {
    localKeyBadge.textContent = "Optional";
    localKeyBadge.className = "badge-pill";
    clearLocalKeyBtn.classList.add("hidden");
  }

  if (s.hasOpenRouterApiKey) {
    orKeyBadge.textContent = "Stored in Keychain";
    orKeyBadge.className = "badge-pill ok";
    clearOrKeyBtn.classList.remove("hidden");
  } else {
    orKeyBadge.textContent = "Not set";
    orKeyBadge.className = "badge-pill warn";
    clearOrKeyBtn.classList.add("hidden");
  }
}

function renderPresetUi(preset: CleanupPresetId): void {
  for (const btn of presetButtons) {
    const active = btn.dataset.preset === preset;
    btn.classList.toggle("active", active);
  }
  if (preset === "custom") {
    presetDesc.textContent = "Using your custom cleanup instructions.";
    statCleanup.textContent = currentSettings?.cleanupEnabled ? "Custom" : "Off";
  } else {
    const spec = CLEANUP_PRESETS[preset];
    presetDesc.textContent = spec.description;
    statCleanup.textContent = currentSettings?.cleanupEnabled ? spec.label.split(" ")[0] ?? spec.label : "Off";
  }
}

function renderBanner(): void {
  const permsMissing = !currentPerms.accessibility || currentPerms.microphone !== "granted";
  const cloudKeyMissing = currentSettings?.backend === "openrouter" && !currentSettings.hasOpenRouterApiKey;

  navPermDot.classList.toggle("hidden", !permsMissing);

  if (permsMissing) {
    setupBanner.classList.remove("hidden");
    setupBannerTitle.textContent = "Finish macOS setup";
    setupBannerDesc.textContent = "Grant Accessibility and Microphone access so holding Fn works in every app.";
    setupBannerCta.textContent = "Open Permissions";
    setupBannerCta.onclick = () => switchTab("permissions");
  } else if (cloudKeyMissing) {
    setupBanner.classList.remove("hidden");
    setupBannerTitle.textContent = "Add your OpenRouter API key";
    setupBannerDesc.textContent = "Cloud dictation requires an OpenRouter API key stored in Keychain.";
    setupBannerCta.textContent = "Open Providers";
    setupBannerCta.onclick = () => switchTab("providers");
  } else {
    setupBanner.classList.add("hidden");
  }
}

function applySettings(s: PublicSettings): void {
  currentSettings = s;
  const isLocal = s.backend === "local";

  // Sidebar & Overview cards
  sidebarEngineLabel.textContent = isLocal ? "Local · oMLX" : "Cloud · OpenRouter";
  overviewLocalCard.classList.toggle("active", isLocal);
  overviewLocalCard.setAttribute("aria-checked", String(isLocal));
  overviewOrCard.classList.toggle("active", !isLocal);
  overviewOrCard.setAttribute("aria-checked", String(!isLocal));

  // Providers cards
  provLocalCard.classList.toggle("active", isLocal);
  provLocalCard.setAttribute("aria-checked", String(isLocal));
  provOrCard.classList.toggle("active", !isLocal);
  provOrCard.setAttribute("aria-checked", String(!isLocal));
  localFields.classList.toggle("hidden", !isLocal);
  openRouterFields.classList.toggle("hidden", isLocal);

  // Inputs & selects
  localBaseUrl.value = s.local.baseUrl;
  renderKeyBadges(s);

  populateSelectWithCustom(
    localSttSelect,
    localSttCustom,
    [{ id: s.local.sttModel, name: s.local.sttModel }],
    s.local.sttModel,
  );
  populateSelectWithCustom(
    localCleanupSelect,
    localCleanupCustom,
    [{ id: s.local.cleanupModel, name: s.local.cleanupModel }],
    s.local.cleanupModel,
  );
  populateSelectWithCustom(orSttSelect, orSttCustom, DEFAULT_OR_STT_MODELS, s.openrouter.sttModel);
  populateSelectWithCustom(
    orCleanupSelect,
    orCleanupCustom,
    DEFAULT_OR_CLEANUP_MODELS,
    s.openrouter.cleanupModel,
  );

  // Dictation tab & synced Overview switches
  populateLanguages(s.language);
  cleanupEnabled.checked = s.cleanupEnabled;
  overviewCleanupToggle.checked = s.cleanupEnabled;
  cleanupControls.classList.toggle("disabled", !s.cleanupEnabled);
  restoreClipboard.checked = s.restoreClipboard;
  overviewClipboardToggle.checked = s.restoreClipboard;
  launchAtLogin.checked = s.launchAtLogin;
  cleanupPrompt.value = s.cleanupPrompt;
  renderPresetUi(s.cleanupPreset);
  renderBanner();
}

async function savePatch(patch: SettingsPatch, toastMsg = "Saved"): Promise<void> {
  try {
    const updated = await window.whisperLoom.updateSettings(patch);
    applySettings(updated);
    if (toastMsg) showToast(toastMsg);
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), true);
  }
}

function getDraftConnection(backend: BackendKind) {
  if (backend === "local") {
    return {
      backend,
      baseUrl: localBaseUrl.value.trim() || undefined,
      apiKey: localApiKey.value.trim() || undefined,
    };
  }
  return {
    backend,
    apiKey: orApiKey.value.trim() || undefined,
  };
}

// ================= Permissions =================

function applyMacosPermissionCopy(): void {
  const major = appInfo?.macosMajorVersion ?? null;
  if (major !== null && major >= 27) {
    permAccTitle.textContent = "System & App Protection Override";
    permAccDesc.innerHTML =
      "On macOS 27+, enable <strong>Whisper Loom</strong> under <em>Privacy &amp; Security → System &amp; App Protection Override</em>.";
  } else {
    permAccTitle.textContent = "Accessibility";
    permAccDesc.innerHTML =
      "On macOS 15–26, enable <strong>Whisper Loom</strong> under <em>Privacy &amp; Security → Accessibility</em> for global <code>Fn</code> capture and auto-paste.";
  }
}

function syncPermPolling(): void {
  const permsMissing = !currentPerms.accessibility || currentPerms.microphone !== "granted";
  const shouldPoll = permsMissing && document.visibilityState === "visible" && document.hasFocus();

  if (shouldPoll && !permPollTimer) {
    permPollTimer = setInterval(() => {
      void refreshPermissions();
    }, 2000);
  } else if (!shouldPoll && permPollTimer) {
    clearInterval(permPollTimer);
    permPollTimer = null;
  }
}

async function refreshPermissions(): Promise<void> {
  const p = await window.whisperLoom.checkPermissions();
  currentPerms = p;

  permAccessibility.textContent = p.accessibility ? "Granted" : "Not Granted";
  permAccessibility.className = `badge-pill ${p.accessibility ? "ok" : "err"}`;
  grantAccessibilityBtn.classList.toggle("hidden", p.accessibility);

  if (p.microphone === "granted") {
    permMicrophone.textContent = "Granted";
    permMicrophone.className = "badge-pill ok";
    grantMicrophoneBtn.classList.add("hidden");
  } else if (p.microphone === "denied") {
    permMicrophone.textContent = "Denied";
    permMicrophone.className = "badge-pill err";
    grantMicrophoneBtn.classList.remove("hidden");
  } else {
    permMicrophone.textContent = "Not Determined";
    permMicrophone.className = "badge-pill warn";
    grantMicrophoneBtn.classList.remove("hidden");
  }

  renderBanner();
  syncPermPolling();
}

// ================= History & Stats =================

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderStatsAndOverviewRecent(): void {
  statCount.textContent = String(currentHistory.length);
  if (currentHistory.length > 0) {
    const avgMs = currentHistory.reduce((sum, item) => sum + item.latencyMs, 0) / currentHistory.length;
    statLatency.textContent = `${(avgMs / 1000).toFixed(2)}s`;
    navHistoryCount.textContent = String(currentHistory.length);
    navHistoryCount.classList.remove("hidden");
  } else {
    statLatency.textContent = "—";
    navHistoryCount.classList.add("hidden");
  }

  overviewRecentList.innerHTML = "";
  const preview = currentHistory.slice(0, 3);
  if (preview.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.innerHTML = "No dictations yet. Hold <kbd>Fn</kbd> to try your first one.";
    overviewRecentList.appendChild(li);
    return;
  }

  for (const item of preview) {
    const li = document.createElement("li");
    li.className = "recent-item";
    li.title = "Click to copy";

    const textEl = document.createElement("span");
    textEl.className = "recent-text";
    textEl.textContent = item.finalText;

    const metaEl = document.createElement("span");
    metaEl.className = "recent-meta";
    metaEl.textContent = `${formatRelativeTime(item.timestamp)} · ${(item.latencyMs / 1000).toFixed(2)}s`;

    li.appendChild(textEl);
    li.appendChild(metaEl);
    li.addEventListener("click", async () => {
      await window.whisperLoom.copyHistoryText(item.finalText);
      showToast("Copied to clipboard");
    });
    overviewRecentList.appendChild(li);
  }
}

function renderHistoryList(): void {
  const query = historySearch.value.trim().toLowerCase();
  const filtered = query
    ? currentHistory.filter(
        (item) =>
          item.finalText.toLowerCase().includes(query) ||
          item.rawText.toLowerCase().includes(query),
      )
    : currentHistory;

  clearHistoryBtn.disabled = currentHistory.length === 0;
  historyList.innerHTML = "";

  if (filtered.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-card";
    li.innerHTML = query
      ? "No dictations match your search."
      : "No dictations recorded yet. Hold <kbd>Fn</kbd> anywhere to start.";
    historyList.appendChild(li);
    return;
  }

  for (const item of filtered) {
    const li = document.createElement("li");
    li.className = "history-item";

    const textEl = document.createElement("div");
    textEl.className = "history-text";
    textEl.textContent = item.finalText;
    li.appendChild(textEl);

    const footerEl = document.createElement("div");
    footerEl.className = "history-footer";

    const metaEl = document.createElement("div");
    metaEl.className = "history-meta";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = new Date(item.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    metaEl.appendChild(timeSpan);

    const backendTag = document.createElement("span");
    backendTag.className = "meta-tag";
    backendTag.textContent = item.backend === "local" ? "oMLX" : "OpenRouter";
    metaEl.appendChild(backendTag);

    const latSpan = document.createElement("span");
    latSpan.textContent = `${(item.latencyMs / 1000).toFixed(2)}s`;
    metaEl.appendChild(latSpan);

    if (item.cleanupStatus === "polished") {
      const tag = document.createElement("span");
      tag.className = "meta-tag polished";
      tag.textContent = "Polished";
      metaEl.appendChild(tag);
    } else if (item.cleanupStatus === "fallback") {
      const tag = document.createElement("span");
      tag.className = "meta-tag fallback";
      tag.textContent = "Raw (fallback)";
      if (item.cleanupError) tag.title = item.cleanupError;
      metaEl.appendChild(tag);
    } else {
      const tag = document.createElement("span");
      tag.className = "meta-tag";
      tag.textContent = "Raw";
      metaEl.appendChild(tag);
    }

    if (typeof item.costUsd === "number" && item.costUsd > 0) {
      const costSpan = document.createElement("span");
      costSpan.textContent = `$${item.costUsd.toFixed(5)}`;
      metaEl.appendChild(costSpan);
    }

    const actionsEl = document.createElement("div");
    actionsEl.className = "history-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-secondary btn-sm";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async () => {
      await window.whisperLoom.copyHistoryText(item.finalText);
      copyBtn.textContent = "✓ Copied";
      setTimeout(() => {
        copyBtn.textContent = "Copy";
      }, 1400);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.title = "Delete dictation";
    delBtn.setAttribute("aria-label", "Delete dictation");
    delBtn.innerHTML =
      '<svg viewBox="0 0 20 20" fill="none"><path d="M4.5 6h11M8 6V4.5h4V6m-5.5 0 .7 9.5a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9L13.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    delBtn.addEventListener("click", async () => {
      const updated = await window.whisperLoom.deleteHistoryItem(item.id);
      setHistory(updated);
    });

    actionsEl.appendChild(copyBtn);
    actionsEl.appendChild(delBtn);

    footerEl.appendChild(metaEl);
    footerEl.appendChild(actionsEl);
    li.appendChild(footerEl);

    const normalizedRaw = item.rawText.replace(/\s+/g, " ").trim();
    const normalizedFinal = item.finalText.replace(/\s+/g, " ").trim();
    if (item.cleanupStatus === "polished" && normalizedRaw && normalizedRaw !== normalizedFinal) {
      const details = document.createElement("details");
      details.className = "diff-details";
      const summary = document.createElement("summary");
      summary.textContent = "Compare raw transcript";
      const rawBox = document.createElement("div");
      rawBox.className = "diff-raw";
      rawBox.textContent = normalizedRaw;
      details.appendChild(summary);
      details.appendChild(rawBox);
      li.appendChild(details);
    }

    historyList.appendChild(li);
  }
}

function setHistory(items: HistoryItem[]): void {
  currentHistory = items;
  renderStatsAndOverviewRecent();
  renderHistoryList();
}

// ================= Model Loading & Custom Model Inputs =================

function wireModelSelect(
  select: HTMLSelectElement,
  customInput: HTMLInputElement,
  saveModel: (modelId: string) => Promise<void>,
): void {
  select.addEventListener("change", () => {
    if (select.value === CUSTOM_OPTION_VALUE) {
      customInput.classList.remove("hidden");
      customInput.focus();
      return;
    }
    customInput.classList.add("hidden");
    void saveModel(select.value);
  });

  const commitCustom = () => {
    const val = customInput.value.trim();
    if (!val) return;
    void saveModel(val);
  };
  customInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitCustom();
    }
  });
  customInput.addEventListener("blur", commitCustom);
}

async function refreshModels(backend: BackendKind): Promise<void> {
  setConnStatus(`Fetching ${backend === "local" ? "local" : "OpenRouter"} models…`);
  try {
    const catalog = await window.whisperLoom.listModels(getDraftConnection(backend));
    if (backend === "local") {
      populateSelectWithCustom(
        localSttSelect,
        localSttCustom,
        catalog.sttModels,
        currentSettings?.local.sttModel ?? localSttSelect.value,
      );
      populateSelectWithCustom(
        localCleanupSelect,
        localCleanupCustom,
        catalog.cleanupModels,
        currentSettings?.local.cleanupModel ?? localCleanupSelect.value,
      );
    } else {
      populateSelectWithCustom(
        orSttSelect,
        orSttCustom,
        catalog.sttModels,
        currentSettings?.openrouter.sttModel ?? orSttSelect.value,
      );
      populateSelectWithCustom(
        orCleanupSelect,
        orCleanupCustom,
        catalog.cleanupModels,
        currentSettings?.openrouter.cleanupModel ?? orCleanupSelect.value,
      );
    }
    setConnStatus(
      `Loaded ${catalog.sttModels.length} STT & ${catalog.cleanupModels.length} cleanup models`,
      "ok",
    );
  } catch (err) {
    setConnStatus(err instanceof Error ? err.message : String(err), "err");
  }
}

function wirePasswordToggle(input: HTMLInputElement, btn: HTMLButtonElement): void {
  btn.addEventListener("click", () => {
    const revealing = input.type === "password";
    input.type = revealing ? "text" : "password";
    btn.setAttribute("aria-label", revealing ? "Hide API key" : "Show API key");
  });
}

// ================= Event Wiring =================

// Sidebar tab navigation + keyboard arrows
navTabs.forEach((tabBtn, idx) => {
  tabBtn.addEventListener("click", () => {
    const tab = tabBtn.dataset.tab as TabId | undefined;
    if (tab) switchTab(tab);
  });
  tabBtn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const next = navTabs[(idx + delta + navTabs.length) % navTabs.length];
      if (next?.dataset.tab) {
        switchTab(next.dataset.tab as TabId);
        next.focus();
      }
    }
  });
});

// Overview shortcuts
$("overview-manage-providers").addEventListener("click", () => switchTab("providers"));
$("overview-view-history").addEventListener("click", () => switchTab("history"));

for (const card of [overviewLocalCard, overviewOrCard, provLocalCard, provOrCard]) {
  card.addEventListener("click", () => {
    const backend = card.dataset.backend as BackendKind | undefined;
    if (!backend || currentSettings?.backend === backend) return;
    setConnStatus("");
    void savePatch({ backend }, backend === "local" ? "Switched to Local (oMLX)" : "Switched to OpenRouter");
  });
}

const handleCleanupToggle = (checked: boolean) => {
  void savePatch({ cleanupEnabled: checked }, checked ? "AI Cleanup enabled" : "AI Cleanup disabled");
};
overviewCleanupToggle.addEventListener("change", () => handleCleanupToggle(overviewCleanupToggle.checked));
cleanupEnabled.addEventListener("change", () => handleCleanupToggle(cleanupEnabled.checked));

const handleClipboardToggle = (checked: boolean) => {
  void savePatch({ restoreClipboard: checked }, checked ? "Clipboard restore on" : "Clipboard restore off");
};
overviewClipboardToggle.addEventListener("change", () =>
  handleClipboardToggle(overviewClipboardToggle.checked),
);
restoreClipboard.addEventListener("change", () => handleClipboardToggle(restoreClipboard.checked));

launchAtLogin.addEventListener("change", () => {
  void savePatch(
    { launchAtLogin: launchAtLogin.checked },
    launchAtLogin.checked ? "Will launch at login" : "Launch at login off",
  );
});

// Playground
$("playground-copy").addEventListener("click", async () => {
  const val = playgroundInput.value;
  if (!val) return;
  await window.whisperLoom.copyHistoryText(val);
  showToast("Copied playground text");
});
$("playground-clear").addEventListener("click", () => {
  playgroundInput.value = "";
  playgroundInput.focus();
});

// Providers
$("test-conn").addEventListener("click", async () => {
  const backend = currentSettings?.backend ?? "local";
  setConnStatus("Testing connection…");
  const res = await window.whisperLoom.testConnection(getDraftConnection(backend));
  setConnStatus(`${res.message} (${res.latencyMs} ms)`, res.ok ? "ok" : "err");
});

const saveLocalUrl = () => {
  const val = localBaseUrl.value.trim();
  if (!val || val === currentSettings?.local.baseUrl) return;
  void savePatch({ local: { baseUrl: val } }, "Local server URL updated");
};
$("save-local-url").addEventListener("click", saveLocalUrl);
localBaseUrl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    saveLocalUrl();
  }
});

wirePasswordToggle(localApiKey, $<HTMLButtonElement>("toggle-local-key"));
wirePasswordToggle(orApiKey, $<HTMLButtonElement>("toggle-or-key"));

$("save-local-key").addEventListener("click", async () => {
  const key = localApiKey.value.trim();
  if (!key) return;
  await savePatch({ localApiKey: key }, "Local API key saved to Keychain");
  localApiKey.value = "";
});
clearLocalKeyBtn.addEventListener("click", async () => {
  const updated = await window.whisperLoom.clearApiKey("local");
  applySettings(updated);
  showToast("Local API key cleared");
});

$("save-or-key").addEventListener("click", async () => {
  const key = orApiKey.value.trim();
  if (!key) return;
  await savePatch({ openrouterApiKey: key }, "OpenRouter key saved to Keychain");
  orApiKey.value = "";
});
clearOrKeyBtn.addEventListener("click", async () => {
  const updated = await window.whisperLoom.clearApiKey("openrouter");
  applySettings(updated);
  showToast("OpenRouter API key cleared");
});

$("refresh-local-models").addEventListener("click", () => void refreshModels("local"));
$("refresh-or-models").addEventListener("click", () => void refreshModels("openrouter"));

wireModelSelect(localSttSelect, localSttCustom, (model) =>
  savePatch({ local: { sttModel: model } }, "Local STT model updated"),
);
wireModelSelect(localCleanupSelect, localCleanupCustom, (model) =>
  savePatch({ local: { cleanupModel: model } }, "Local cleanup model updated"),
);
wireModelSelect(orSttSelect, orSttCustom, (model) =>
  savePatch({ openrouter: { sttModel: model } }, "OpenRouter STT model updated"),
);
wireModelSelect(orCleanupSelect, orCleanupCustom, (model) =>
  savePatch({ openrouter: { cleanupModel: model } }, "OpenRouter cleanup model updated"),
);

// Dictation
languageSelect.addEventListener("change", () => {
  void savePatch({ language: languageSelect.value }, "Language updated");
});

for (const btn of presetButtons) {
  btn.addEventListener("click", () => {
    const preset = btn.dataset.preset as CleanupPresetId | undefined;
    if (!preset) return;
    if (preset === "custom") {
      void savePatch({ cleanupPreset: "custom" }, "Custom prompt mode");
      cleanupPrompt.focus();
    } else {
      const prompt = CLEANUP_PRESETS[preset].prompt;
      void savePatch({ cleanupPreset: preset, cleanupPrompt: prompt }, `${CLEANUP_PRESETS[preset].label} preset applied`);
    }
  });
}

const savePrompt = () => {
  const val = cleanupPrompt.value.trim();
  if (!val) return;
  if (val === currentSettings?.cleanupPrompt) return;
  const matchedPreset = (Object.keys(CLEANUP_PRESETS) as Array<Exclude<CleanupPresetId, "custom">>).find(
    (k) => CLEANUP_PRESETS[k].prompt === val,
  );
  void savePatch(
    { cleanupPrompt: val, cleanupPreset: matchedPreset ?? "custom" },
    "Cleanup prompt saved",
  );
};
$("save-prompt").addEventListener("click", savePrompt);
cleanupPrompt.addEventListener("blur", savePrompt);
$("reset-prompt").addEventListener("click", () => {
  void savePatch(
    { cleanupPreset: "default", cleanupPrompt: CLEANUP_PRESETS.default.prompt },
    "Prompt reset to default",
  );
});

// History
historySearch.addEventListener("input", renderHistoryList);

clearHistoryBtn.addEventListener("click", async () => {
  if (!clearArmed) {
    clearArmed = true;
    clearHistoryBtn.textContent = "Confirm Clear?";
    clearHistoryBtn.className = "btn btn-danger btn-sm";
    if (clearConfirmTimer) clearTimeout(clearConfirmTimer);
    clearConfirmTimer = setTimeout(() => {
      clearArmed = false;
      clearHistoryBtn.textContent = "Clear All";
      clearHistoryBtn.className = "btn btn-secondary btn-sm";
    }, 3500);
    return;
  }

  if (clearConfirmTimer) clearTimeout(clearConfirmTimer);
  clearArmed = false;
  clearHistoryBtn.textContent = "Clear All";
  clearHistoryBtn.className = "btn btn-secondary btn-sm";
  const updated = await window.whisperLoom.clearHistory();
  setHistory(updated);
  showToast("History cleared");
});

// Permissions
$("recheck-perms").addEventListener("click", async () => {
  await refreshPermissions();
  showToast("Permissions rechecked");
});
grantAccessibilityBtn.addEventListener("click", async () => {
  await window.whisperLoom.requestAccessibilityPermission();
  await refreshPermissions();
});
grantMicrophoneBtn.addEventListener("click", async () => {
  await window.whisperLoom.requestMicrophonePermission();
  await refreshPermissions();
});
$("open-keyboard").addEventListener("click", () => void window.whisperLoom.openKeyboardSettings());

// Auto-poll lifecycle
window.addEventListener("focus", () => {
  void refreshPermissions();
  syncPermPolling();
});
window.addEventListener("blur", syncPermPolling);
document.addEventListener("visibilitychange", syncPermPolling);

// Live history updates from main process
window.whisperLoom.onHistoryUpdated((items) => {
  setHistory(items);
});

// ================= Init =================

async function init(): Promise<void> {
  const [info, settings, history] = await Promise.all([
    window.whisperLoom.getAppInfo(),
    window.whisperLoom.getSettings(),
    window.whisperLoom.getHistory(),
  ]);
  appInfo = info;
  appVersionEl.textContent = `v${info.version}`;
  applyMacosPermissionCopy();
  applySettings(settings);
  setHistory(history);
  await refreshPermissions();
}

void init();
