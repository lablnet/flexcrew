/**
 * Which on-screen windows belong to the app a request names. Pure, so the rule that decides
 * what a screenshot may show is tested on its own.
 *
 * The rule fails closed: a request that names an app (by window, process or name) and finds
 * none of its windows gets nothing, never the focused window or the whole screen. A name
 * matches exactly first (case ignored, the app's name or its bundle id), so "Notes" never
 * means "Sticky Notes"; a partial name counts only when every window it matches belongs to
 * one process, so "code" does not pick between two editors.
 */

import type { DesktopWindowInfo } from '../../types/desktopControl.js';

/** What a request names; all fields optional. */
export interface AppWindowQuery {
  windowId?: string;
  pid?: number;
  appName?: string;
}

/** The app's process and its windows, front to back as the OS listed them. */
export interface AppWindows {
  pid: number;
  appName: string;
  appId: string;
  windows: DesktopWindowInfo[];
}

const normalize = (value: string) => value.trim().toLowerCase();

/** Whether a window's app is exactly `name` (its name or bundle id, case ignored). */
export function isAppNamed(window: Pick<DesktopWindowInfo, 'appName' | 'appId'>, name: string): boolean {
  const wanted = normalize(name);
  return wanted.length > 0 && (normalize(window.appName) === wanted || normalize(window.appId) === wanted);
}

function partOfName(window: DesktopWindowInfo, wanted: string): boolean {
  return normalize(window.appName).includes(wanted) || normalize(window.appId).includes(wanted);
}

/** Windows grouped under one process; the front-most window's process when several run. */
function groupOf(matches: DesktopWindowInfo[], windows: DesktopWindowInfo[]): AppWindows | null {
  const first = matches.find((w) => w.isFocused) ?? matches[0];
  if (!first) return null;
  return {
    pid: first.pid,
    appName: first.appName,
    appId: first.appId,
    windows: windows.filter((w) => w.pid === first.pid),
  };
}

/** The windows of the app a name stands for, or null when none or more than one app could be meant. */
export function windowsOfAppNamed(windows: DesktopWindowInfo[], name: string): AppWindows | null {
  const wanted = normalize(name);
  if (!wanted) return null;
  const exact = windows.filter((w) => isAppNamed(w, wanted));
  if (exact.length > 0) return groupOf(exact, windows);
  const partial = windows.filter((w) => partOfName(w, wanted));
  const pids = new Set(partial.map((w) => w.pid));
  return pids.size === 1 ? groupOf(partial, windows) : null;
}

/**
 * The windows a request means. A named window, process or app that is not on screen is null;
 * only a request that names nothing falls back to the focused window's app.
 */
export function resolveAppWindows(windows: DesktopWindowInfo[], query: AppWindowQuery): AppWindows | null {
  if (query.windowId) {
    const window = windows.find((w) => w.windowId === query.windowId);
    if (!window) return null;
    if (query.appName && !isAppNamed(window, query.appName) && !windowsOfAppNamed([window], query.appName)) return null;
    return groupOf([window], windows);
  }
  if (query.pid !== undefined) {
    const own = windows.filter((w) => w.pid === query.pid);
    // A process id names the app only while the same app still holds it: a reused id is another app.
    if (own.length === 0 || (query.appName && !windowsOfAppNamed(own, query.appName))) return null;
    return groupOf(own, windows);
  }
  if (query.appName) return windowsOfAppNamed(windows, query.appName);
  return groupOf(windows.filter((w) => w.isFocused), windows) ?? groupOf(windows.slice(0, 1), windows);
}

/** Marks the error for a named app with no window on screen; checked by `code`, since it may cross a process boundary. */
export const APP_WINDOW_MISSING = 'app_window_missing';

/** A request named an app that has no window on screen; nothing was captured or done instead. */
export class AppWindowMissingError extends Error {
  readonly code = APP_WINDOW_MISSING;
  constructor(query: AppWindowQuery) {
    super(`${query.appName?.trim() || 'The app'} has no window on screen.`);
    this.name = 'AppWindowMissingError';
  }
}

/** Whether an error is an `AppWindowMissingError`, also after it was copied across a process boundary. */
export function isAppWindowMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === APP_WINDOW_MISSING;
}

/** Whether a request names a window, process or app (and so must never widen to the screen). */
export function namesAnApp(query: AppWindowQuery): boolean {
  return Boolean(query.windowId || query.pid !== undefined || query.appName?.trim());
}
