/**
 * Desktop side of `compare_to_design`: renders the design screen and the running page at one
 * viewport in throw-away offscreen windows, compares them with core's `compareRasters`, and keeps
 * the pictures for the card.
 *
 * Both windows are sandboxed, have no preload and an in-memory session of their own (no cookies of
 * the user's browsing). The design window can load nothing but the page it was given; the preview
 * window only its own origin, so a page cannot pull in other sites. They are not the chat's
 * browser page (the agent browses with `web_browser`); they exist so both pictures have exactly the
 * same viewport, and are destroyed as soon as the picture is taken.
 */
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, session, type NativeImage } from 'electron';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { compareRasters, type Raster } from '@flexcrew/core/services/design/designCompare.js';
import { COMPARE_ID } from '@flexcrew/core/services/design/compareCard.js';
import type { DesignComparer, DesignCompareRequest, DesignCompareResult } from '@flexcrew/core/types/designComparer.js';

const MAX_SIDE = 4000;
const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 700;
const KEEP_PICTURES = 40;
const AGENT_WIDTH = 1000;

const folder = () => join(getFlexCrewHome(), 'design-compare');

/** Electron's bitmap is BGRA; the comparison wants RGBA. */
export function rasterOfImage(image: NativeImage, width: number, height: number): Raster {
  const size = image.getSize();
  const fitted = size.width === width && size.height === height ? image : image.resize({ width, height });
  const bgra = fitted.toBitmap();
  const data = new Uint8Array(bgra.length);
  for (let i = 0; i < bgra.length; i += 4) {
    data[i] = bgra[i + 2]!; data[i + 1] = bgra[i + 1]!; data[i + 2] = bgra[i]!; data[i + 3] = bgra[i + 3]!;
  }
  return { width, height, data };
}

/** The origin of a web address (http or https only); null for anything else, including `file:` whose origin is the string "null". */
export function webOriginOf(address: string): string | null {
  try {
    const parsed = new URL(address);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin !== 'null' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/** Reject after `ms`, and stop the timer once the work is over so nothing is left waiting. */
function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([work, timeout]).finally(() => { if (timer) clearTimeout(timer); });
}

/** One throw-away (in-memory) session per allowed origin, with its request filter set once; calls reuse it instead of leaving a new session behind each time. */
const MAX_ORIGIN_SESSIONS = 8;
const sessions = new Map<string, { partition: string; ses: Electron.Session }>();
function sessionFor(origin: string | null): { partition: string; ses: Electron.Session } {
  const key = origin ?? 'page-only';
  const existing = sessions.get(key);
  if (existing) return existing;
  // Bounded: the oldest origin's session is dropped (a new one is made if it comes back).
  if (sessions.size >= MAX_ORIGIN_SESSIONS) sessions.delete(sessions.keys().next().value as string);
  const partition = `design-compare-${randomBytes(6).toString('hex')}`;
  const ses = session.fromPartition(partition);
  ses.webRequest.onBeforeRequest((details, callback) => {
    let allowed = details.url.startsWith('data:') || details.url.startsWith('blob:');
    if (!allowed && origin) allowed = webOriginOf(details.url) === origin;
    callback({ cancel: !allowed });
  });
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  const created = { partition, ses };
  sessions.set(key, created);
  return created;
}

/** Picture of `url` at `width`×`height`. `origin` is the only site it may load from (null: only the page itself). */
async function capture(url: string, width: number, height: number, origin: string | null, signal?: AbortSignal): Promise<NativeImage> {
  const { partition, ses } = sessionFor(origin);
  const win = new BrowserWindow({
    show: false, width, height, useContentSize: true, frame: false, resizable: false, backgroundColor: '#ffffff',
    webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true, backgroundThrottling: false, webSecurity: true },
  });
  const abort = () => { if (!win.isDestroyed()) win.destroy(); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const contents = win.webContents;
    contents.setFrameRate(10);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, target) => {
      if (!origin || webOriginOf(target) !== origin) event.preventDefault();
    });
    await withTimeout(win.loadURL(url), LOAD_TIMEOUT_MS, 'The page did not load in time.');
    // Fonts and first paint, then a short rest so transitions end.
    await withTimeout(contents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true'), 3000, 'fonts').catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
    if (win.isDestroyed()) throw new Error('The check was stopped.');
    return await withTimeout(contents.capturePage(), 10_000, 'The picture could not be taken in time.');
  } finally {
    signal?.removeEventListener('abort', abort);
    abort();
    // Awaited: the next screen of the same origin reuses this session and must not load into a clearing store.
    await ses.clearStorageData().catch(() => undefined);
  }
}

async function prune(): Promise<void> {
  try {
    const names = await fs.readdir(folder());
    const stats = await Promise.all(names.map(async name => ({ name, at: (await fs.stat(join(folder(), name))).mtimeMs })));
    for (const old of stats.sort((a, b) => b.at - a.at).slice(KEEP_PICTURES * 2)) await fs.unlink(join(folder(), old.name)).catch(() => undefined);
  } catch { /* nothing to prune yet */ }
}

const agentPicture = (image: NativeImage): string => {
  const size = image.getSize();
  const scaled = size.width > AGENT_WIDTH ? image.resize({ width: AGENT_WIDTH }) : image;
  return `data:image/jpeg;base64,${scaled.toJPEG(80).toString('base64')}`;
};

export function createDesktopDesignComparer(): DesignComparer {
  return {
    async compare(request: DesignCompareRequest, signal?: AbortSignal): Promise<DesignCompareResult> {
      const width = Math.min(MAX_SIDE, Math.max(16, Math.round(request.width)));
      const height = Math.min(MAX_SIDE, Math.max(16, Math.round(request.height)));
      const design = await capture(`data:text/html;base64,${Buffer.from(request.designHtml).toString('base64')}`, width, height, null, signal);
      const previewOrigin = webOriginOf(request.previewUrl);
      if (!previewOrigin) throw new Error('The page to check must be a web address (http or https).');
      const build = await capture(request.previewUrl, width, height, previewOrigin, signal);
      const comparison = compareRasters(rasterOfImage(design, width, height), rasterOfImage(build, width, height));
      const id = randomBytes(8).toString('hex');
      await fs.mkdir(folder(), { recursive: true });
      await Promise.all([
        fs.writeFile(join(folder(), `${id}.design.png`), design.resize({ width, height }).toPNG()),
        fs.writeFile(join(folder(), `${id}.build.png`), build.resize({ width, height }).toPNG()),
      ]);
      void prune();
      return { id, comparison, designImage: agentPicture(design), buildImage: agentPicture(build) };
    },
  };
}

/** A stored picture for the card, as a data URL; null when the id or side is not valid or the file is gone. */
export async function readComparePicture(id: unknown, side: unknown): Promise<string | null> {
  if (typeof id !== 'string' || !COMPARE_ID.test(id) || (side !== 'design' && side !== 'build')) return null;
  try {
    return `data:image/png;base64,${(await fs.readFile(join(folder(), `${id}.${side}.png`))).toString('base64')}`;
  } catch {
    return null;
  }
}

