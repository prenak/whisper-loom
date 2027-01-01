import zlib from "node:zlib";
import { Menu, Tray, nativeImage } from "electron";
import type { AppSettings, BackendKind, DictationStatus, HistoryItem } from "../shared/types";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crc]);
}

/**
 * Generates a crisp 36x36 (2x Retina for 18pt) monochrome RGBA PNG waveform template icon.
 * Electron's nativeImage.createFromDataURL does not decode SVG; raw PNG guarantees visibility.
 */
function createWaveformTrayPng(): Buffer {
  const width = 36;
  const height = 36;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  // 4 rounded vertical bars (x0, x1, y0, y1 in 36x36 space)
  const bars: Array<[number, number, number, number]> = [
    [5, 8, 13, 22],
    [12, 15, 8, 27],
    [19, 22, 4, 31],
    [26, 29, 10, 25],
  ];

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < width; x++) {
      let inside = false;
      for (const [x0, x1, y0, y1] of bars) {
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
          const corner = (x === x0 || x === x1) && (y === y0 || y === y1);
          if (!corner) {
            inside = true;
            break;
          }
        }
      }
      if (inside) {
        const px = rowStart + 1 + x * 4;
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 255;
      }
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

function truncatePreview(text: string, maxLen = 38): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1)}…`;
}

export interface TrayCallbacks {
  getSettings: () => AppSettings;
  getLatestHistory?: () => HistoryItem | undefined;
  onCopyLatest?: (text: string) => void;
  onSelectBackend: (backend: BackendKind) => void;
  onToggleCleanup: (enabled: boolean) => void;
  onOpenSettings: () => void;
  onQuit: () => void;
}

export class AppTray {
  private readonly tray: Tray;
  private status: DictationStatus = "idle";

  constructor(private readonly callbacks: TrayCallbacks) {
    const png = createWaveformTrayPng();
    const icon = nativeImage.createFromBuffer(png, { width: 18, height: 18, scaleFactor: 2 });
    icon.setTemplateImage(true);

    this.tray = new Tray(icon);
    this.tray.setToolTip("Whisper Loom — Hold Fn to dictate");
    this.tray.on("double-click", () => this.callbacks.onOpenSettings());
    this.refresh();
  }

  setStatus(status: DictationStatus): void {
    this.status = status;
    this.refresh();
  }

  refresh(): void {
    const settings = this.callbacks.getSettings();
    const statusLabel = this.formatStatus(this.status);
    const latest = this.callbacks.getLatestHistory?.();

    const template: Electron.MenuItemConstructorOptions[] = [
      { label: `Whisper Loom · ${statusLabel}`, enabled: false },
      { label: "Hold Fn to dictate · Esc to cancel", enabled: false },
      { type: "separator" },
    ];

    if (latest && this.callbacks.onCopyLatest) {
      const onCopy = this.callbacks.onCopyLatest;
      template.push(
        {
          label: `Copy Last: "${truncatePreview(latest.finalText)}"`,
          click: () => onCopy(latest.finalText),
        },
        { type: "separator" },
      );
    }

    template.push(
      {
        label: "Backend: Local (oMLX)",
        type: "radio",
        checked: settings.backend === "local",
        click: () => this.callbacks.onSelectBackend("local"),
      },
      {
        label: "Backend: OpenRouter",
        type: "radio",
        checked: settings.backend === "openrouter",
        click: () => this.callbacks.onSelectBackend("openrouter"),
      },
      { type: "separator" },
      {
        label: "AI Cleanup (Polish Transcript)",
        type: "checkbox",
        checked: settings.cleanupEnabled,
        click: (item) => this.callbacks.onToggleCleanup(item.checked),
      },
      { type: "separator" },
      {
        label: "Open Whisper Loom...",
        accelerator: "CommandOrControl+,",
        click: () => this.callbacks.onOpenSettings(),
      },
      {
        label: "Quit Whisper Loom",
        accelerator: "CommandOrControl+Q",
        click: () => this.callbacks.onQuit(),
      },
    );

    const menu = Menu.buildFromTemplate(template);
    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    this.tray.destroy();
  }

  private formatStatus(status: DictationStatus): string {
    switch (status) {
      case "idle":
        return "Ready";
      case "recording":
        return "Listening...";
      case "transcribing":
        return "Transcribing...";
      case "cleaning":
        return "Polishing...";
      case "pasting":
        return "Pasting...";
      case "done":
        return "Pasted";
      case "cancelled":
        return "Cancelled";
      case "error":
        return "Error";
    }
  }
}
