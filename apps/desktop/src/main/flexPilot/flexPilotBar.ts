/**
 * The Flex Pilot bar: a small window that opens over any app, like a menu-bar popover. It hangs
 * from the menu-bar icon when opened from there, otherwise it sits at the top centre of the
 * display the pointer is on. It closes when it loses focus, unless Flex Pilot is waiting for an
 * answer, and it is kept out of screen captures while a task runs, so Flex Pilot never reads it.
 *
 * The page is sandboxed, cannot navigate or open windows, and may call only the routes in
 * `FLEX_PILOT_BAR_ALLOWED_CHANNELS` (its own preload).
 */

import { BrowserWindow, screen, type WebContents } from 'electron';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { is } from '@electron-toolkit/utils';
import { trustApplicationContents } from '../ipcSecurity.js';
import type { FlexPilotSummon } from '../../shared/types/flexPilotBar.js';
import { barBounds, BAR_SIZE, type Rect } from './flexPilotBarLayout.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface FlexPilotBarDeps {
  /** True while Flex Pilot waits for the user's answer: the bar then stays open without focus. */
  waiting: () => boolean;
}

/** How long after a resize the bar is placed again with the window's own zoom factor. */
const ZOOM_SETTLE_MS = 150;

export class FlexPilotBar {
  private win: BrowserWindow | null = null;
  private ready: Promise<void> | null = null;
  /** The zoom the page last measured its height at; null: ask the window. */
  private pageZoom: number | null = null;
  /** A second look at the zoom shortly after a resize: the page's own report can come before its zoom changed. */
  private settle: ReturnType<typeof setTimeout> | null = null;
  /** The icon the bar hangs from, kept so a resize keeps it in place. */
  private anchor: Rect | null = null;
  private contentHeight: number = BAR_SIZE.minHeight;

  constructor(private readonly deps: FlexPilotBarDeps) {}

  /** Whether `contents` is the bar's page. */
  owns(contents: WebContents | null | undefined): boolean {
    return !!contents && !!this.win && !this.win.isDestroyed() && this.win.webContents.id === contents.id;
  }

  isVisible(): boolean {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible();
  }

  /** Open the bar (hanging from `anchor` when given) and, with `summon`, aim it and maybe listen. */
  async show(options: { anchor?: Rect | null; summon?: FlexPilotSummon } = {}): Promise<void> {
    const win = this.window();
    this.anchor = options.anchor ?? null;
    this.place();
    await this.ready;
    if (win.isDestroyed()) return;
    if (options.summon) win.webContents.send('flex-pilot:summon', options.summon);
    win.show();
    win.focus();
  }

  /** The menu-bar icon: open the bar under it, or close it when it is open. */
  async toggle(anchor: Rect | null, summon: () => Promise<FlexPilotSummon>): Promise<void> {
    if (this.isVisible()) return this.hide();
    await this.show({ anchor, summon: await summon() });
  }

  hide(): void {
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }

  /** The page's content height changed: the window follows, inside the display. */
  resize(height: unknown, pixelRatio?: unknown): void {
    if (typeof height !== 'number' || !Number.isFinite(height)) return;
    this.contentHeight = height;
    // The zoom the page measured at: its pixel ratio over the display's scale. The layout keeps it
    // within sane limits; without a ratio the window's own zoom factor is used.
    const win = this.win;
    const scale = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()).scaleFactor : 0;
    this.pageZoom = typeof pixelRatio === 'number' && Number.isFinite(pixelRatio) && pixelRatio > 0 && scale > 0 ? Math.round((pixelRatio / scale) * 100) / 100 : null;
    this.place();
    // Then once more with the window's own zoom factor, which is right by then whatever the report said.
    if (this.settle) clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.settle = null;
      this.pageZoom = null;
      this.place();
    }, ZOOM_SETTLE_MS);
  }

  /** While a task runs the bar stays out of screen captures, so the model never sees it. */
  setProtected(working: boolean): void {
    if (this.win && !this.win.isDestroyed()) this.win.setContentProtection(working);
  }

  send(channel: string, payload: unknown): void {
    const win = this.win;
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
  }

  dispose(): void {
    if (this.settle) clearTimeout(this.settle);
    this.settle = null;
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    this.ready = null;
  }

  private place(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    const point = this.anchor ? { x: this.anchor.x, y: this.anchor.y } : screen.getCursorScreenPoint();
    const workArea = screen.getDisplayNearestPoint(point).workArea;
    // The page's zoom is shared with the app window (same origin): the window follows it.
    win.setBounds(barBounds(workArea, this.contentHeight, this.anchor, this.pageZoom ?? win.webContents.getZoomFactor()));
  }

  private window(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const win = new BrowserWindow({
      // On macOS a non-activating panel (like Spotlight): the bar takes the keyboard while the app
      // the user was in stays in front, and FlexCrew's own windows are not brought forward.
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      width: BAR_SIZE.width,
      height: BAR_SIZE.minHeight,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: true,
      title: 'Flex Pilot',
      webPreferences: {
        // CommonJS build of preload/flexPilotBar.ts: sandboxed preloads cannot be ES modules.
        preload: join(__dirname, '../preload/flexPilotBar.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    });
    win.setAlwaysOnTop(true, 'floating');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    trustApplicationContents(win.webContents, 'flex-pilot-bar');
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-redirect', (event) => event.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // Like a popover: clicking elsewhere closes it, unless Flex Pilot is waiting for an answer.
    win.on('blur', () => {
      if (!this.deps.waiting()) this.hide();
    });
    win.once('closed', () => {
      if (this.win === win) {
        this.win = null;
        this.ready = null;
      }
    });
    this.ready = (is.dev && process.env.ELECTRON_RENDERER_URL
      ? win.loadURL(`${process.env.ELECTRON_RENDERER_URL.replace(/\/$/, '')}/flexPilotBar.html`)
      : win.loadFile(join(__dirname, '../renderer/flexPilotBar.html'))
    ).catch(() => undefined);
    this.win = win;
    return win;
  }
}
