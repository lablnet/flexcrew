import type { BrowserWindow, WebContents } from 'electron';

/**
 * Single source of truth for the primary FlexCrew application window.
 *
 * Host modules (agent events, voice bridges, Desktop Crew actions) must target this window
 * explicitly instead of scanning `BrowserWindow.getAllWindows()` and matching titles, which
 * would also hit the Desktop Crew, DataHub monitors and any future auxiliary window.
 */
let primaryWindow: BrowserWindow | null = null;
let primaryWindowFactory: (() => BrowserWindow) | null = null;

/** Record the window created by `createWindow` as the primary window; cleared automatically on close. */
export function registerPrimaryWindow(win: BrowserWindow): void {
  primaryWindow = win;
  win.once('closed', () => {
    if (primaryWindow === win) primaryWindow = null;
  });
}

/** Inject the shared `createWindow` so auxiliary surfaces can reopen the app window after it was closed. */
export function setPrimaryWindowFactory(factory: () => BrowserWindow): void {
  primaryWindowFactory = factory;
}

/** The live primary window, or `null` when it has been closed (or not created yet). */
export function getPrimaryWindow(): BrowserWindow | null {
  return primaryWindow && !primaryWindow.isDestroyed() ? primaryWindow : null;
}

/** The primary window's renderer, when it exists. */
export function getPrimaryWebContents(): WebContents | null {
  const win = getPrimaryWindow();
  return win && !win.webContents.isDestroyed() ? win.webContents : null;
}

/** Return the primary window, recreating it through the registered factory when it was closed. */
export function ensurePrimaryWindow(): BrowserWindow | null {
  const existing = getPrimaryWindow();
  if (existing) return existing;
  return primaryWindowFactory ? primaryWindowFactory() : null;
}

/** Restore, show and focus the primary window (recreating it if needed). */
export function focusPrimaryWindow(): BrowserWindow | null {
  const win = ensurePrimaryWindow();
  if (!win) return null;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  return win;
}

/**
 * Send an event to the primary renderer. When the window was just (re)created its page is still
 * loading, so the event is delivered once the document has finished loading instead of being lost.
 */
export function sendToPrimaryWindow(channel: string, payload: unknown): void {
  const win = getPrimaryWindow();
  if (!win) return;
  const contents = win.webContents;
  if (contents.isLoading()) {
    contents.once('did-finish-load', () => {
      if (!contents.isDestroyed()) contents.send(channel, payload);
    });
    return;
  }
  contents.send(channel, payload);
}
