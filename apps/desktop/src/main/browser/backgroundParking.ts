import { BrowserWindow, type Session, type WebContentsView } from 'electron';
import { getBrowserAccessPolicy } from '@flexcrew/core/services/browser/background/bridge.js';
import { LocalRequestGuard } from '@flexcrew/core/services/browser/background/urlGuard.js';
import {
  INITIAL_SURFACE,
  commandFinished,
  commandStarted,
  surfaceMode,
  type SurfaceState,
} from './backgroundSurface.js';

const VIEWPORT = { width: 1280, height: 800 };
/** Opacity while a command runs: enough for the page to be painted, too little to be seen. */
const EXPOSED_OPACITY = 0.01;
/** Time for a freshly exposed page to paint before it is read or captured. */
const PAINT_SETTLE_MS = 150;

/**
 * Where a chat's browser page lives while the browser pane is not showing it. The page is the same
 * one the pane shows: opening the pane moves it out of here and into the app window, closing the
 * pane moves it back, and the agent can keep working on it either way.
 *
 * The holding window is never shown as a normal window. While a command runs it is exposed at 1%
 * opacity, click-through and not focusable, because a page in a truly hidden window is not painted.
 */
export class BackgroundParking {
  private window: BrowserWindow | null = null;
  private state: SurfaceState = INITIAL_SURFACE;
  /** Parked pages by webContents id, with the chat they belong to. */
  private readonly parked = new Map<number, string>();
  private readonly guardedSessions = new WeakSet<Session>();
  private readonly guard = new LocalRequestGuard();

  private ensureWindow(): BrowserWindow {
    if (this.window && !this.window.isDestroyed()) return this.window;
    const window = new BrowserWindow({
      ...VIEWPORT,
      useContentSize: true,
      show: false,
      focusable: false,
      skipTaskbar: true,
      title: 'FlexCrew background pages',
      backgroundColor: '#121216',
      // The window shows no application page of its own and gets no preload.
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.setIgnoreMouseEvents(true);
    window.setOpacity(EXPOSED_OPACITY);
    this.window = window;
    return window;
  }

  /** Whether this page is currently held out of view. */
  holds(view: WebContentsView): boolean {
    return !view.webContents.isDestroyed() && this.parked.has(view.webContents.id);
  }

  /** Take a page out of view. It keeps running; nothing is paused. */
  park(view: WebContentsView, sessionName: string): void {
    if (view.webContents.isDestroyed()) return;
    const window = this.ensureWindow();
    if (!window.contentView.children.includes(view)) window.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, ...VIEWPORT });
    view.setVisible(true);
    // Timers must keep running in a window that is not on screen.
    view.webContents.setBackgroundThrottling(false);
    this.parked.set(view.webContents.id, sessionName);
    this.guardSession(view.webContents.session);
    const id = view.webContents.id;
    view.webContents.once('destroyed', () => this.parked.delete(id));
  }

  /** Give a page back so it can be shown in the app window (or destroyed). */
  release(view: WebContentsView): void {
    if (!view.webContents.isDestroyed()) this.parked.delete(view.webContents.id);
    if (this.window && !this.window.isDestroyed() && this.window.contentView.children.includes(view)) {
      this.window.contentView.removeChildView(view);
    }
  }

  /**
   * While a page is out of view only the agent is driving it, so its requests to this computer or
   * the local network are cancelled unless the user approved that host for the chat. This covers
   * redirects and sub-requests, which the approval on `open` cannot. Pages shown in the pane are
   * not filtered: there the user is browsing.
   */
  private guardSession(session: Session): void {
    if (this.guardedSessions.has(session)) return;
    this.guardedSessions.add(session);
    const policy = getBrowserAccessPolicy();
    session.webRequest.onBeforeRequest((details, callback) => {
      const sessionName = details.webContentsId === undefined ? undefined : this.parked.get(details.webContentsId);
      if (!sessionName) {
        callback({});
        return;
      }
      void this.guard
        .blocks(details.url, (host) => policy.isLocalHostAllowed(sessionName, host))
        .then(
          (cancel) => callback({ cancel }),
          () => callback({ cancel: true })
        );
    });
  }

  private present(): void {
    const window = this.window;
    if (!window || window.isDestroyed()) return;
    if (surfaceMode(this.state) === 'hidden') window.hide();
    // Never `show()` or `focus()`: the user's focus must not move.
    else if (!window.isVisible()) window.showInactive();
  }

  /** Run one command on a parked page with the page painted, then take it off screen again. */
  async run<T>(operation: () => Promise<T>): Promise<T> {
    this.state = commandStarted(this.state);
    this.present();
    try {
      await new Promise((resolve) => setTimeout(resolve, PAINT_SETTLE_MS));
      return await operation();
    } finally {
      this.state = commandFinished(this.state);
      this.present();
    }
  }

  dispose(): void {
    this.parked.clear();
    if (this.window && !this.window.isDestroyed()) this.window.destroy();
    this.window = null;
  }
}
