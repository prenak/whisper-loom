import type { PillStatePayload } from "../../shared/types";

const pillEl = document.getElementById("pill") as HTMLElement;
const labelEl = document.getElementById("label") as HTMLElement;
const timerEl = document.getElementById("timer") as HTMLElement;
const badgeEl = document.getElementById("badge") as HTMLElement;
const barEls = Array.from(document.querySelectorAll<HTMLElement>(".bar"));

const BAR_COUNT = barEls.length;
const CENTER = (BAR_COUNT - 1) / 2;

let currentStatus: PillStatePayload["status"] = "idle";
let targetRms = 0;
let smoothRms = 0;
let startedAt: number | undefined;
let rafId: number | null = null;
const barHeights = new Array<number>(BAR_COUNT).fill(4);
const rmsHistory = new Array<number>(Math.ceil(CENTER) + 1).fill(0);
let lastHistorySample = 0;

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, "0")}`;
}

function animate(now: number): void {
  if (currentStatus !== "recording") {
    rafId = null;
    return;
  }

  // Smooth exponential easing toward live RMS
  const alpha = targetRms > smoothRms ? 0.42 : 0.16;
  smoothRms += (targetRms - smoothRms) * alpha;

  // Propagate wave smoothly from center outward every ~42ms
  if (now - lastHistorySample >= 42) {
    lastHistorySample = now;
    rmsHistory.pop();
    rmsHistory.unshift(smoothRms);
  }

  for (let i = 0; i < BAR_COUNT; i++) {
    const dist = Math.abs(i - CENTER);
    const delayIdx = Math.min(rmsHistory.length - 1, Math.round(dist));
    const envelope = Math.max(0.32, 1.0 - dist * 0.17);
    const idleBreath = 0.08 + 0.06 * Math.sin(now * 0.0045 - dist * 0.65);
    const energy = Math.max(idleBreath, rmsHistory[delayIdx] ?? smoothRms);
    const desired = 4 + energy * 15.5 * envelope;

    const prev = barHeights[i] ?? 4;
    const next = prev + (desired - prev) * 0.32;
    barHeights[i] = next;

    const el = barEls[i];
    if (el) {
      el.style.height = `${Math.min(19, Math.max(4, next)).toFixed(1)}px`;
    }
  }

  if (startedAt !== undefined) {
    timerEl.textContent = formatElapsed(Date.now() - startedAt);
  }

  rafId = requestAnimationFrame(animate);
}

function startLoop(): void {
  if (rafId !== null) return;
  lastHistorySample = performance.now();
  rafId = requestAnimationFrame(animate);
}

function stopLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  targetRms = 0;
  smoothRms = 0;
  rmsHistory.fill(0);
  barHeights.fill(4);
  for (const el of barEls) {
    el.style.height = "4px";
  }
}

function renderState(payload: PillStatePayload): void {
  const prevStatus = currentStatus;
  currentStatus = payload.status;
  pillEl.dataset.status = payload.status;
  badgeEl.textContent = payload.backend === "openrouter" ? "Cloud" : "oMLX";

  if (payload.status === "idle") {
    pillEl.classList.remove("visible");
    startedAt = undefined;
    stopLoop();
    return;
  }

  if (!pillEl.classList.contains("visible")) {
    pillEl.classList.add("visible");
  }

  switch (payload.status) {
    case "recording": {
      if (prevStatus !== "recording") {
        startedAt = payload.startedAt ?? Date.now();
        timerEl.textContent = "0:00";
      } else if (payload.startedAt !== undefined) {
        startedAt = payload.startedAt;
      }
      targetRms = Math.max(0, Math.min(1, payload.rms ?? 0));
      labelEl.textContent = "Listening";
      startLoop();
      break;
    }
    case "transcribing":
      stopLoop();
      labelEl.textContent = payload.message || "Transcribing…";
      break;
    case "cleaning":
      stopLoop();
      labelEl.textContent = payload.message || "Polishing…";
      break;
    case "pasting":
      stopLoop();
      labelEl.textContent = "Pasting…";
      break;
    case "done":
      stopLoop();
      labelEl.textContent = "Pasted";
      break;
    case "cancelled":
      stopLoop();
      labelEl.textContent = "Cancelled";
      break;
    case "error":
      stopLoop();
      labelEl.textContent = payload.message || "Error";
      break;
  }
}

window.whisperLoom.onPillState(renderState);
