/**
 * What `open "..."` and `copy X Y W H` do on this computer, decided here and carried out by the
 * host. The host only supplies the OS calls (`OpenHost`, `ClipboardHost`); every target is read
 * and checked here first, so a host never sees a path, a flag or a scheme it should not act on.
 */

import type { DesktopCaptureResult } from '../../../types/desktopControl.js';
import type { ExecuteResult } from '../planner/planRunner.js';
import type { Rect } from '../grammar/types.js';
import { hasScheme, instantLink, openTargetError } from '../grammar/links.js';
import type { PilotAppAccess } from './appAccess.js';

/** Folders `open` reaches by name; never a path. */
export const KNOWN_FOLDERS = ['home', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'] as const;
export type KnownFolder = (typeof KNOWN_FOLDERS)[number];

const FOLDER_NAMES: Readonly<Record<string, KnownFolder>> = {
  home: 'home',
  'home folder': 'home',
  desktop: 'desktop',
  documents: 'documents',
  downloads: 'downloads',
  pictures: 'pictures',
  photos: 'pictures',
  music: 'music',
  movies: 'videos',
  videos: 'videos',
};

/** Longest app name `open` accepts. */
const MAX_APP_CHARS = 100;
/** Letters (any script), digits, spaces and the punctuation app names use; never a path or an option. */
const APP_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .&'+()_-]*$/u;

export type OpenTarget =
  | { kind: 'link'; url: string }
  | { kind: 'folder'; folder: KnownFolder }
  | { kind: 'app'; name: string }
  | { kind: 'invalid'; error: string };

/** Read an `open` target: a web or mail link, a known folder, or an app name. */
export function classifyOpenTarget(raw: string): OpenTarget {
  const name = raw.trim();
  if (!name) return { kind: 'invalid', error: 'open needs a name' };
  const link = hasScheme(name) ? name : instantLink(name);
  if (link) {
    const error = openTargetError(link);
    return error ? { kind: 'invalid', error } : { kind: 'link', url: link };
  }
  const folder = FOLDER_NAMES[name.toLowerCase()];
  if (folder) return { kind: 'folder', folder };
  if (/[/\\]/.test(name) || name.includes('..')) return { kind: 'invalid', error: `open a folder by its name (${KNOWN_FOLDERS.join(', ')}), never a path` };
  if (name.length > MAX_APP_CHARS || !APP_NAME.test(name)) return { kind: 'invalid', error: 'that is not an app name' };
  return { kind: 'app', name };
}

/** The app an `open` line names, or null for a link, a folder or an invalid target. */
export function appOpenedBy(raw: string): string | null {
  const target = classifyOpenTarget(raw);
  return target.kind === 'app' ? target.name : null;
}

/** The OS calls behind `open`. Each gets only a checked target. */
export interface OpenHost {
  openLink(url: string): Promise<void>;
  openFolder(folder: KnownFolder): Promise<void>;
  /** Launch or switch to an app; `background` keeps the app the user has in front. */
  openApp(name: string, options: { background: boolean }): Promise<void>;
}

/** The OS call behind `copy`: put this part of the screenshot on the clipboard as a picture. */
export interface ClipboardHost {
  copyImage(dataUrl: string, region: Rect): Promise<void>;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Carry out an `open` target. An app goes through the app policy first, like any action on it:
 * a blocked app is refused and ends the task, one not yet allowed is asked about.
 */
export async function openTarget(
  host: OpenHost,
  raw: string,
  options: { access?: Pick<PilotAppAccess, 'refusal'>; background: boolean },
  signal: AbortSignal,
): Promise<ExecuteResult> {
  const target = classifyOpenTarget(raw);
  try {
    switch (target.kind) {
      case 'invalid':
        return { ok: false, error: target.error };
      case 'link':
        await host.openLink(target.url);
        return { ok: true };
      case 'folder':
        await host.openFolder(target.folder);
        return { ok: true };
      case 'app': {
        const refused = await options.access?.refusal({ target: { appName: target.name } }, signal);
        if (refused) return { ok: false, error: refused, denied: true };
        if (signal.aborted) return { ok: false, error: 'stopped' };
        await host.openApp(target.name, { background: options.background });
        return { ok: true };
      }
    }
  } catch (error) {
    return { ok: false, error: `could not open ${raw.trim()}: ${message(error)}` };
  }
}

/** The part of a capture a `copy` region covers, kept inside the image; null when nothing is left. */
export function copyRegion(region: Rect, capture: Pick<DesktopCaptureResult, 'imageWidth' | 'imageHeight'>): Rect | null {
  const x = Math.max(0, Math.floor(region.x));
  const y = Math.max(0, Math.floor(region.y));
  const right = Math.min(capture.imageWidth, Math.ceil(region.x + region.w));
  const bottom = Math.min(capture.imageHeight, Math.ceil(region.y + region.h));
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}

/** Carry out `copy`: the region, kept inside the screenshot, goes to the clipboard as a picture. */
export async function copyCapture(host: ClipboardHost, capture: DesktopCaptureResult, region: Rect, signal: AbortSignal): Promise<ExecuteResult> {
  const inside = copyRegion(region, capture);
  if (!inside) return { ok: false, error: 'that region is outside the screenshot' };
  if (signal.aborted) return { ok: false, error: 'stopped' };
  try {
    await host.copyImage(capture.dataUrl, inside);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: `could not copy: ${message(error)}` };
  }
}
