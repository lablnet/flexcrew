/**
 * `flexcrew://` deep links. This file is the only parser: a pure function from an untrusted URL to
 * a small, validated request. It never touches the disk and never starts anything; the host
 * (`main/deepLinks.ts`) checks the folder and asks the user before acting.
 *
 * Supported routes:
 * - `flexcrew://code/new?folder=<absolute path>&q=<prompt>`: new Code chat (both parameters optional)
 * - `flexcrew://chat/<session name>`: open an existing chat
 * - `flexcrew://issue?folder=<absolute path>&number=<n>`: new Code chat for that repository's issue
 *   (the issue text is only pre-filled, never sent)
 * - `flexcrew://auth/callback?code=<code>&state=<state>`: the browser handing back a sign-in (the host checks `state`
 *   against the sign-in it started; a link with no matching sign-in does nothing)
 */

export const DEEP_LINK_SCHEME = 'flexcrew';

/** Upper bounds for values taken from a link. Anything longer is rejected, never truncated. */
export const DEEP_LINK_LIMITS = {
  url: 8192,
  prompt: 4000,
  folder: 1024,
  sessionName: 255,
} as const;

export type DeepLink =
  | { kind: 'new-code'; folder?: string; prompt?: string }
  | { kind: 'open-chat'; sessionName: string }
  | { kind: 'issue'; folder: string; number: number }
  | { kind: 'auth-callback'; code: string; state: string };

export type DeepLinkParseResult = { ok: true; link: DeepLink } | { ok: false; reason: string };

/** What the host tells the renderer to do after it has validated (and, for folders, confirmed) a link. */
export type DeepLinkAction =
  | { kind: 'open-chat'; sessionName: string }
  | { kind: 'prefill-code'; prompt: string }
  | { kind: 'start-issue'; number: number };

const SESSION_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// C0 controls and DEL. A prompt may keep tab and line breaks; nothing else may carry them.
const CONTROL = /[\u0000-\u001f\u007f]/;
const CONTROL_EXCEPT_WHITESPACE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const reject = (reason: string): DeepLinkParseResult => ({ ok: false, reason });

/** A full path on this computer. `//host/share` and `\\\\host\\share` are network paths: on Windows merely checking them would contact that host before the user has agreed. */
function isAbsolutePath(value: string): boolean {
  if (value.startsWith('//') || value.startsWith('\\\\')) return false;
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value);
}

function single(params: URLSearchParams, key: string): string | undefined | null {
  const values = params.getAll(key);
  if (values.length > 1) return null;
  return values[0];
}

function parseNewCode(params: URLSearchParams): DeepLinkParseResult {
  for (const key of params.keys()) {
    if (key !== 'folder' && key !== 'q') return reject(`Unknown parameter "${key.slice(0, 40)}".`);
  }
  const folder = single(params, 'folder');
  const prompt = single(params, 'q');
  if (folder === null || prompt === null) return reject('A parameter is given more than once.');

  const link: { kind: 'new-code'; folder?: string; prompt?: string } = { kind: 'new-code' };
  if (folder !== undefined && folder !== '') {
    if (folder.length > DEEP_LINK_LIMITS.folder) return reject('The folder path is too long.');
    if (CONTROL.test(folder)) return reject('The folder path contains invalid characters.');
    if (!isAbsolutePath(folder)) return reject('The folder must be a full path.');
    link.folder = folder;
  }
  if (prompt !== undefined && prompt !== '') {
    if (prompt.length > DEEP_LINK_LIMITS.prompt) return reject('The prompt is too long.');
    if (CONTROL_EXCEPT_WHITESPACE.test(prompt)) return reject('The prompt contains invalid characters.');
    link.prompt = prompt;
  }
  return { ok: true, link };
}

function parseIssue(params: URLSearchParams): DeepLinkParseResult {
  for (const key of params.keys()) {
    if (key !== 'folder' && key !== 'number') return reject(`Unknown parameter "${key.slice(0, 40)}".`);
  }
  const folder = single(params, 'folder');
  const raw = single(params, 'number');
  if (folder === null || raw === null) return reject('A parameter is given more than once.');
  if (!folder) return reject('The link does not name a folder.');
  if (folder.length > DEEP_LINK_LIMITS.folder) return reject('The folder path is too long.');
  if (CONTROL.test(folder)) return reject('The folder path contains invalid characters.');
  if (!isAbsolutePath(folder)) return reject('The folder must be a full path.');
  if (!raw || !/^[1-9][0-9]{0,8}$/.test(raw)) return reject('The issue number is not valid.');
  return { ok: true, link: { kind: 'issue', folder, number: Number(raw) } };
}

const AUTH_VALUE = /^[A-Za-z0-9_-]{16,200}$/;

function parseAuthCallback(segments: string[], params: URLSearchParams): DeepLinkParseResult {
  if (segments.length !== 1 || segments[0] !== 'callback') return reject('Unknown link.');
  for (const key of params.keys()) {
    if (key !== 'code' && key !== 'state') return reject(`Unknown parameter "${key.slice(0, 40)}".`);
  }
  const code = single(params, 'code');
  const state = single(params, 'state');
  if (code === null || state === null) return reject('A parameter is given more than once.');
  if (!code || !state || !AUTH_VALUE.test(code) || !AUTH_VALUE.test(state)) return reject('The sign-in link is not valid.');
  return { ok: true, link: { kind: 'auth-callback', code, state } };
}

function parseOpenChat(segments: string[], params: URLSearchParams): DeepLinkParseResult {
  if (segments.length !== 1) return reject('The link does not name a chat.');
  if ([...params.keys()].length > 0) return reject('This link does not take parameters.');
  const sessionName = segments[0]!;
  if (sessionName.length > DEEP_LINK_LIMITS.sessionName) return reject('The chat name is too long.');
  if (!SESSION_NAME.test(sessionName)) return reject('The chat name is not valid.');
  return { ok: true, link: { kind: 'open-chat', sessionName } };
}

/** Parse an untrusted URL. Unknown routes, extra parameters and over-long values are rejected. */
export function parseDeepLink(raw: unknown): DeepLinkParseResult {
  if (typeof raw !== 'string' || !raw) return reject('The link is empty.');
  if (raw.length > DEEP_LINK_LIMITS.url) return reject('The link is too long.');

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return reject('The link is not a valid address.');
  }
  if (url.protocol !== `${DEEP_LINK_SCHEME}:`) return reject('The link is not a FlexCrew link.');
  if (url.username || url.password || url.port || url.hash) return reject('The link has parts FlexCrew does not accept.');

  let segments: string[];
  try {
    segments = url.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part));
  } catch {
    return reject('The link is not a valid address.');
  }
  const route = url.hostname.toLowerCase();

  if (route === 'code') {
    if (segments.length !== 1 || segments[0] !== 'new') return reject('Unknown link.');
    return parseNewCode(url.searchParams);
  }
  if (route === 'issue') {
    if (segments.length > 0) return reject('Unknown link.');
    return parseIssue(url.searchParams);
  }
  if (route === 'auth') return parseAuthCallback(segments, url.searchParams);
  if (route === 'chat') return parseOpenChat(segments, url.searchParams);
  return reject('Unknown link.');
}

/** The first `flexcrew://` argument of a command line (Windows and Linux pass the link in argv). */
export function findDeepLinkArgument(argv: readonly string[]): string | undefined {
  return argv.find(arg => typeof arg === 'string' && arg.toLowerCase().startsWith(`${DEEP_LINK_SCHEME}://`));
}
