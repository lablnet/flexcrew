/**
 * Flex Pilot's see-through overlay: one transparent window over a display that shows the run's
 * drawings and Guide's pointers. It never takes focus or clicks (they pass through to the apps
 * below), is kept out of screen captures so Flex Pilot never reads its own marks, cannot navigate
 * or open windows, and has no preload: the scene goes in as data through `executeJavaScript`.
 */

import { BrowserWindow, screen } from 'electron';
import type { OverlayHost } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import type { OverlayShape } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';
import { PILOT_OVERLAY_PAGE } from './pilotOverlayPage.js';
import { shapeAnchor, shapesOnDisplay, type DisplayArea } from './pilotOverlayLayout.js';

const PAGE_URL = `data:text/html;charset=utf-8,${encodeURIComponent(PILOT_OVERLAY_PAGE)}`;

export class PilotOverlayWindow implements OverlayHost {
  private window: BrowserWindow | null = null;
  private ready: Promise<void> | null = null;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;

  show(shapes: readonly OverlayShape[]): void {
    this.cancelClear();
    if (shapes.length === 0) return this.hide();
    const first = shapeAnchor(shapes[0]!);
    const display = screen.getDisplayNearestPoint({ x: Math.round(first.x), y: Math.round(first.y) }).bounds;
    void this.render(shapesOnDisplay(shapes, display), display);
  }

  clear(afterMs: number): void {
    this.cancelClear();
    if (afterMs <= 0) return this.hide();
    this.clearTimer = setTimeout(() => this.hide(), afterMs);
  }

  dispose(): void {
    this.cancelClear();
    if (this.window && !this.window.isDestroyed()) this.window.destroy();
    this.window = null;
    this.ready = null;
  }

  private async render(shapes: OverlayShape[], display: DisplayArea): Promise<void> {
    const win = this.ensureWindow();
    await this.ready;
    if (win.isDestroyed()) return;
    win.setBounds(display);
    // JSON is a plain data literal here; the page draws it with text nodes and SVG attributes.
    await win.webContents.executeJavaScript(`window.render(${JSON.stringify(shapes)})`).catch(() => undefined);
    if (!win.isVisible()) win.showInactive();
  }

  private hide(): void {
    const win = this.window;
    if (!win || win.isDestroyed()) return;
    void win.webContents.executeJavaScript('window.render([])').catch(() => undefined);
    win.hide();
  }

  private cancelClear(): void {
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.clearTimer = null;
  }

  private ensureWindow(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) return this.window;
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
    this.ready = win.loadURL(PAGE_URL).catch(() => undefined);
    win.on('closed', () => {
      if (this.window === win) {
        this.window = null;
        this.ready = null;
      }
    });
    this.window = win;
    return win;
  }
}
