/**
 * Screenshot capture into chat: a whole screen, a window, or a region dragged on a transparent
 * overlay. The image is staged through the same path as pasted files (`stageAttachmentBlobs`, so
 * the size caps apply) for the chat that is open. Rules live in `captureGeometry.ts`.
 *
 * Only the application window may ask for a capture; the overlay window can only report a
 * rectangle. Capture acts on this computer and needs the OS screen-recording permission on macOS.
 */
import { app, BrowserWindow, desktopCapturer, globalShortcut, screen, shell, systemPreferences, type Display, type IpcMainInvokeEvent } from 'electron';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { stageAttachmentBlobs } from '../attachmentHandlers.js';
import { isTrustedApplicationContents, trustApplicationContents } from '../ipcSecurity.js';
import {
  MAX_CAPTURE_SOURCES, REGION_TIMEOUT_MS, captureSizeFor, isCaptureSourceId, mayRequestScreenshot, normalizeRegion,
  regionInPixels, screenshotName, type Rect,
} from './captureGeometry.js';
import { REGION_OVERLAY_URL } from './regionOverlayPage.js';
import type { CaptureResult, CaptureSource } from '../../shared/types/capture.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const THUMBNAIL = { width: 320, height: 200 };
const MACOS_SCREEN_RECORDING_SETTINGS = 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture';

export interface ScreenCaptureDeps {
  /** Chat that is open; a screenshot is attached to it. */
  currentSession(): string | null;
  /** Bring the app window forward and hand it attachments captured from the global shortcut. */
  deliver(attachments: MessageAttachment[]): void;
  /** Tell the user a capture started from the shortcut could not be made. */
  notify(result: CaptureResult): void;
}

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/** Whether the OS lets this app read the screen. Only macOS has a permission to check. */
function permissionGranted(): boolean {
  if (process.platform !== 'darwin') return true;
  return systemPreferences.getMediaAccessStatus('screen') === 'granted';
}

function stage(sessionName: string, png: Buffer): MessageAttachment[] {
  return stageAttachmentBlobs(sessionName, [{ name: screenshotName(new Date()), mimeType: 'image/png', data: png.toString('base64'), kind: 'image' }]);
}

async function captureDisplay(display: Display): Promise<Electron.NativeImage | null> {
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: captureSizeFor(display.size, display.scaleFactor) });
  const source = sources.find(candidate => candidate.display_id === String(display.id)) ?? (sources.length === 1 ? sources[0] : undefined);
  return source && !source.thumbnail.isEmpty() ? source.thumbnail : null;
}

/** One region selection at a time: the overlay window and the promise its messages settle. */
let overlay: { window: BrowserWindow; settle(rect: Rect | null): void } | null = null;

/** Show the overlay on `display` and resolve with the dragged region (display points) or null. */
function selectRegion(display: Display): Promise<Rect | null> {
  overlay?.settle(null);
  return new Promise(resolve => {
    const window = new BrowserWindow({
      ...display.bounds,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      title: 'FlexCrew screenshot',
      webPreferences: {
        // CommonJS build of preload/capture.ts: sandboxed preloads cannot be ES modules.
        preload: join(__dirname, '../preload/capture.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    });
    let settled = false;
    const settle = (rect: Rect | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (overlay?.window === window) overlay = null;
      if (!window.isDestroyed()) window.destroy();
      resolve(rect);
    };
    const timer = setTimeout(() => settle(null), REGION_TIMEOUT_MS);
    overlay = { window, settle };

    trustApplicationContents(window.webContents, 'capture');
    // The overlay shows one fixed page and never goes anywhere else.
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.setAlwaysOnTop(true, 'screen-saver');
    window.once('closed', () => settle(null));
    window.on('blur', () => settle(null));
    window.once('ready-to-show', () => {
      // Started from the global shortcut, FlexCrew may be in the background: without becoming the
      // active app the overlay could be shown but would not receive Esc.
      if (process.platform === 'darwin') app.focus({ steal: true });
      window.show();
      window.focus();
    });
    void window.loadURL(REGION_OVERLAY_URL).catch(() => settle(null));
  });
}

async function captureRegion(sessionName: string, stillOpen: () => boolean): Promise<CaptureResult> {
  if (!permissionGranted()) return { status: 'permission-needed' };
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const region = normalizeRegion(await selectRegion(display), display.size);
  if (!region) return { status: 'cancelled' };
  // The user may have opened another chat while choosing: a picture must not be filed under the one that was open before.
  if (!stillOpen()) return { status: 'failed', message: 'The chat changed while you were choosing. Take the screenshot again.' };
  // Give the overlay a moment to leave the screen so it is not part of the picture.
  await new Promise(done => setTimeout(done, 150));
  const image = await captureDisplay(display);
  if (!image) return { status: 'failed', message: 'The screen could not be captured.' };
  const cropped = image.crop(regionInPixels(region, display.size, image.getSize()));
  return { status: 'captured', attachments: stage(sessionName, cropped.toPNG()) };
}

async function listSources(): Promise<{ status: 'ok'; sources: CaptureSource[] } | { status: 'permission-needed' }> {
  if (!permissionGranted()) return { status: 'permission-needed' };
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: THUMBNAIL, fetchWindowIcons: false });
  return {
    status: 'ok',
    sources: sources
      // The overlay and windows the system cannot draw are not useful choices.
      .filter(source => isCaptureSourceId(source.id) && !source.thumbnail.isEmpty() && source.name !== 'FlexCrew screenshot')
      .slice(0, MAX_CAPTURE_SOURCES)
      .map(source => ({
        id: source.id,
        name: source.name.slice(0, 200),
        kind: source.id.startsWith('screen:') ? 'screen' as const : 'window' as const,
        thumbnailDataUrl: source.thumbnail.toDataURL(),
      })),
  };
}

async function captureSource(sessionName: string, id: unknown): Promise<CaptureResult> {
  if (!isCaptureSourceId(id)) throw new Error('Choose a screen or window from the list.');
  if (!permissionGranted()) return { status: 'permission-needed' };
  // Asked at the size of the biggest display: a second screen can be larger than the primary one.
  const sizes = screen.getAllDisplays().map(display => captureSizeFor(display.size, display.scaleFactor));
  const sources = await desktopCapturer.getSources({
    types: [id.startsWith('screen:') ? 'screen' : 'window'],
    thumbnailSize: { width: Math.max(...sizes.map(size => size.width), 1), height: Math.max(...sizes.map(size => size.height), 1) },
    fetchWindowIcons: false,
  });
  const source = sources.find(candidate => candidate.id === id);
  if (!source || source.thumbnail.isEmpty()) return { status: 'failed', message: 'That window is no longer available. Choose another one.' };
  return { status: 'captured', attachments: stage(sessionName, source.thumbnail.toPNG()) };
}

export function registerScreenCaptureHandlers(handle: Handle, deps: ScreenCaptureDeps): void {
  /** Defence in depth on top of the channel guard: only the application's main frame may capture. */
  const session = (event: IpcMainInvokeEvent): string => {
    if (!mayRequestScreenshot({ senderIsApplication: isTrustedApplicationContents(event.sender), isMainFrame: event.senderFrame === event.sender.mainFrame })) {
      throw new Error('Screenshots can only be requested from the FlexCrew window.');
    }
    const name = deps.currentSession();
    if (!name) throw new Error('Open a chat first.');
    return name;
  };

  handle('capture:list-sources', event => { session(event); return listSources(); });
  handle('capture:source', (event, id: unknown) => captureSource(session(event), id));
  handle('capture:region', event => { const name = session(event); return captureRegion(name, () => deps.currentSession() === name); });
  handle('capture:open-permission-settings', event => {
    session(event);
    return process.platform === 'darwin' ? shell.openExternal(MACOS_SCREEN_RECORDING_SETTINGS) : undefined;
  });

  // The overlay's two messages. Accepted only from the overlay that is open right now.
  const fromOverlay = (event: IpcMainInvokeEvent) => !!overlay && event.sender === overlay.window.webContents;
  handle('capture:region-done', (event, rect: unknown) => {
    if (fromOverlay(event)) overlay!.settle(normalizeRegion(rect, overlay!.window.getBounds()));
  });
  handle('capture:region-cancel', event => {
    if (fromOverlay(event)) overlay!.settle(null);
  });
}

/** Global shortcut for "capture a region into the open chat". Empty accelerator turns it off. */
export function createScreenshotShortcut(deps: ScreenCaptureDeps) {
  let registered: string | null = null;
  let capturing = false;

  const run = async () => {
    if (capturing) return;
    const sessionName = deps.currentSession();
    if (!sessionName) return;
    capturing = true;
    try {
      const result = await captureRegion(sessionName, () => deps.currentSession() === sessionName);
      if (result.status === 'captured') deps.deliver(result.attachments);
      else if (result.status !== 'cancelled') deps.notify(result);
    } catch (error) {
      deps.notify({ status: 'failed', message: error instanceof Error ? error.message : 'The screenshot could not be taken.' });
    } finally {
      capturing = false;
    }
  };

  const unregister = () => {
    if (!registered) return;
    try { globalShortcut.unregister(registered); } catch { /* already gone */ }
    registered = null;
  };

  return {
    /** Apply the accelerator from Settings. An invalid or taken shortcut is skipped. */
    sync(accelerator: string | undefined): void {
      const next = accelerator?.trim() ?? '';
      if (next === (registered ?? '')) return;
      unregister();
      if (!next) return;
      try {
        if (globalShortcut.register(next, () => void run())) registered = next;
      } catch {
        // Invalid or conflicting accelerator: the composer button still works.
      }
    },
    dispose: unregister,
  };
}
