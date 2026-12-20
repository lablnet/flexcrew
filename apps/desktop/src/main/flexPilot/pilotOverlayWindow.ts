/**
 * Flex Pilot's see-through overlay: one transparent window over each display that shows the run's
 * drawings and Guide's pointers. It never takes focus or clicks (they pass through to the apps
 * below), is kept out of screen captures so Flex Pilot never reads its own marks, cannot navigate
 * or open windows, and has no preload: the scene goes in as data through `executeJavaScript`.
 * While drawings are on screen, Esc clears them (the key is taken from the apps only then, and
 * given back as soon as nothing is drawn); it never stops the run.
 */

import { BrowserWindow, globalShortcut, screen } from 'electron';
import { createShortcutBinding, type GlobalShortcutPort } from '../shortcuts/shortcutBinding.js';
import type { OverlayHost } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import type { OverlayShape } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';
import { PILOT_OVERLAY_PAGE } from './pilotOverlayPage.js';
import { scenesByDisplay, type DisplayArea } from './pilotOverlayLayout.js';

/** The key that clears drawings while they are shown. */
export const DISMISS_KEY = 'Escape';

const PAGE_URL = `data:text/html;charset=utf-8,${encodeURIComponent(PILOT_OVERLAY_PAGE)}`;

interface DisplayWindow {
  win: BrowserWindow;
  ready: Promise<void>;
}

export class PilotOverlayWindow implements OverlayHost {
  /** One window per display that shows shapes, by display id. */
  private readonly windows = new Map<number, DisplayWindow>();
  private clearTimer: ReturnType<typeof setTimeout> | null = null;
  /** Esc clears the drawings; held only while something is drawn. */
  private readonly escape;

  constructor(shortcuts: GlobalShortcutPort = globalShortcut) {
    this.escape = createShortcutBinding(shortcuts, () => this.hide());
  }

  show(shapes: readonly OverlayShape[]): void {
    this.cancelClear();
    if (shapes.length === 0) return this.hide();
    const displays: DisplayArea[] = screen.getAllDisplays().map((d) => ({ id: d.id, ...d.bounds }));
    const parts = scenesByDisplay(shapes, displays);
    // A display with no shapes left is cleared; every other one draws its part.
    for (const [id, entry] of this.windows) if (!parts.has(id)) hideWindow(entry.win);
    for (const [id, part] of parts) void this.render(id, part.shapes, part.display);
  }

  /** Where the user's mouse is: an `answer` with no place of its own is shown there. */
  pointer(): { x: number; y: number } {
    return screen.getCursorScreenPoint();
  }

  clear(afterMs: number): void {
    this.cancelClear();
    if (afterMs <= 0) return this.hide();
    this.clearTimer = setTimeout(() => this.hide(), afterMs);
  }

  dispose(): void {
    this.cancelClear();
    this.escape.dispose();
    for (const { win } of this.windows.values()) if (!win.isDestroyed()) win.destroy();
    this.windows.clear();
  }

  private async render(id: number, shapes: OverlayShape[], display: DisplayArea): Promise<void> {
    const { win, ready } = this.windowFor(id);
    await ready;
    if (win.isDestroyed()) return;
    win.setBounds({ x: display.x, y: display.y, width: display.width, height: display.height });
    // JSON is a plain data literal here; the page draws it with text nodes and SVG attributes.
    await win.webContents.executeJavaScript(`window.render(${JSON.stringify(shapes)})`).catch(() => undefined);
    if (!win.isVisible()) win.showInactive();
    this.escape.sync(DISMISS_KEY);
  }

  private hide(): void {
    this.cancelClear();
    this.escape.sync('');
    for (const { win } of this.windows.values()) hideWindow(win);
  }

  private cancelClear(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.clearTimer = null;
  }

  private windowFor(id: number): DisplayWindow {
    const existing = this.windows.get(id);
    if (existing && !existing.win.isDestroyed()) return existing;
    const win = new BrowserWindow({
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
      show: false,
      title: 'Flex Pilot',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: false },
    });
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    // Kept out of screenshots, so Flex Pilot's own captures never contain its marks.
    win.setContentProtection(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    const entry: DisplayWindow = { win, ready: win.loadURL(PAGE_URL).catch(() => undefined) };
    win.on('closed', () => {
      if (this.windows.get(id) === entry) this.windows.delete(id);
    });
    this.windows.set(id, entry);
    return entry;
  }
}

function hideWindow(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  void win.webContents.executeJavaScript('window.render([])').catch(() => undefined);
  win.hide();
}
