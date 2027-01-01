import path from "node:path";
import { BrowserWindow, screen } from "electron";

const PILL_WIDTH = 284;
const PILL_HEIGHT = 62;
const PILL_BOTTOM_MARGIN = 44;

export function createPillWindow(preloadPath: string, rendererRoot: string): BrowserWindow {
  const win = new BrowserWindow({
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setAlwaysOnTop(true, "floating", 1);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(rendererRoot, "pill/index.html"));
  return win;
}

export function positionAndShowPill(win: BrowserWindow): void {
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width, height } = display.workArea;
  const posX = Math.round(x + (width - PILL_WIDTH) / 2);
  const posY = Math.round(y + height - PILL_HEIGHT - PILL_BOTTOM_MARGIN);
  win.setBounds({ x: posX, y: posY, width: PILL_WIDTH, height: PILL_HEIGHT });
  if (!win.isVisible()) {
    win.showInactive();
  }
}

export function createSettingsWindow(
  preloadPath: string,
  rendererRoot: string,
  isQuitting: () => boolean,
): BrowserWindow {
  const win = new BrowserWindow({
    width: 780,
    height: 560,
    minWidth: 680,
    minHeight: 500,
    show: false,
    title: "Whisper Loom",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    vibrancy: "sidebar",
    visualEffectState: "active",
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.on("close", (event) => {
    if (!isQuitting()) {
      event.preventDefault();
      win.hide();
    }
  });

  win.loadFile(path.join(rendererRoot, "settings/index.html"));
  return win;
}
