import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { EventEmitter } from "node:events";
import readline from "node:readline";
import type { HelperCommand, HelperEvent, PermissionStatus } from "../shared/types";

export interface HelperBridgeEvents {
  event: [HelperEvent];
  exit: [number | null];
  error: [Error];
}

const RESTART_BACKOFF_MS = [500, 1500, 3000, 5000, 8000] as const;

export class HelperBridge extends EventEmitter<HelperBridgeEvents> {
  private child: ChildProcessWithoutNullStreams | null = null;
  private pendingPaste: ((result: { ok: boolean; error?: string }) => void) | null = null;
  private pendingPermissions: ((status: PermissionStatus) => void) | null = null;
  private stopped = false;
  private restartAttempts = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly binaryPath: string) {
    super();
  }

  start(): void {
    this.stopped = false;
    this.clearRestartTimer();
    if (this.child) return;

    const child = spawn(this.binaryPath, [], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;

    const rl = readline.createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      if (this.child !== child) return;
      const parsed = parseHelperLine(line);
      if (!parsed) return;
      this.handleEvent(parsed);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (this.child !== child) return;
      const msg = chunk.toString("utf8").trim();
      if (msg) {
        this.emit("event", { event: "error", message: msg });
      }
    });

    child.on("error", (err) => {
      if (this.child !== child) return;
      this.emit("error", err);
    });

    child.on("exit", (code) => {
      rl.close();
      if (this.child !== child) return;
      this.child = null;

      if (this.pendingPaste) {
        this.pendingPaste({ ok: false, error: "Helper exited before paste completed" });
        this.pendingPaste = null;
      }
      if (this.pendingPermissions) {
        this.pendingPermissions({ accessibility: false, microphone: "not_determined" });
        this.pendingPermissions = null;
      }

      this.emit("exit", code);

      if (!this.stopped) {
        this.scheduleRestart();
      }
    });
  }

  stop(): void {
    this.stopped = true;
    this.clearRestartTimer();
    const child = this.child;
    if (!child) return;
    this.child = null;
    child.kill("SIGTERM");
  }

  send(command: HelperCommand): boolean {
    if (!this.child || this.child.killed || !this.child.stdin.writable) {
      return false;
    }
    this.child.stdin.write(`${JSON.stringify(command)}\n`);
    return true;
  }

  cancelRecording(): void {
    this.send({ cmd: "cancel_recording" });
  }

  paste(text: string, restoreClipboard: boolean, timeoutMs = 2000): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      if (!this.send({ cmd: "paste", text, restoreClipboard })) {
        resolve({ ok: false, error: "macOS helper is not running" });
        return;
      }

      const timer = setTimeout(() => {
        if (this.pendingPaste) {
          this.pendingPaste = null;
          resolve({ ok: false, error: "Timed out waiting for paste completion" });
        }
      }, timeoutMs);

      this.pendingPaste = (result) => {
        clearTimeout(timer);
        resolve(result);
      };
    });
  }

  checkPermissions(timeoutMs = 1500): Promise<PermissionStatus> {
    return new Promise((resolve) => {
      if (!this.send({ cmd: "check_permissions" })) {
        resolve({ accessibility: false, microphone: "not_determined" });
        return;
      }

      const timer = setTimeout(() => {
        if (this.pendingPermissions) {
          this.pendingPermissions = null;
          resolve({ accessibility: false, microphone: "not_determined" });
        }
      }, timeoutMs);

      this.pendingPermissions = (status) => {
        clearTimeout(timer);
        resolve(status);
      };
    });
  }

  private scheduleRestart(): void {
    if (this.restartAttempts >= RESTART_BACKOFF_MS.length) {
      this.emit("event", {
        event: "error",
        message: "macOS helper stopped unexpectedly after multiple restart attempts",
      });
      return;
    }
    const delay = RESTART_BACKOFF_MS[this.restartAttempts] ?? 5000;
    this.restartAttempts += 1;
    this.clearRestartTimer();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (!this.stopped) {
        this.start();
      }
    }, delay);
  }

  private clearRestartTimer(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private handleEvent(ev: HelperEvent): void {
    if (ev.event === "ready") {
      this.restartAttempts = 0;
    }
    if (ev.event === "paste_done" && this.pendingPaste) {
      const cb = this.pendingPaste;
      this.pendingPaste = null;
      cb({ ok: ev.ok, error: ev.error });
    }
    if (ev.event === "permissions" && this.pendingPermissions) {
      const cb = this.pendingPermissions;
      this.pendingPermissions = null;
      cb({ accessibility: ev.accessibility, microphone: ev.microphone });
    }
    this.emit("event", ev);
  }
}

export function parseHelperLine(line: string): HelperEvent | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<HelperEvent>;
    if (typeof parsed.event !== "string") return null;
    return parsed as HelperEvent;
  } catch {
    return null;
  }
}
