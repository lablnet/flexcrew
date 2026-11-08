/** Pure rules for the "Continue in browser" desktop sign-in (docs/chat-sync.md). */

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const STATE = /^[A-Za-z0-9_-]{16,128}$/;

export interface DesktopConnectRequest { challenge: string; state: string }

/** The request the desktop app put in the address, or null when anything is off. The page never proceeds on a guess. */
export function parseConnectRequest(search: string): DesktopConnectRequest | null {
  const params = new URLSearchParams(search);
  const challenge = params.get('challenge') ?? '';
  const state = params.get('state') ?? '';
  return CHALLENGE.test(challenge) && STATE.test(state) ? { challenge, state } : null;
}

/** The only place the browser hands the code back to: the app's own link, never a caller-supplied address. */
export function desktopCallbackUrl(code: string, state: string): string {
  const url = new URL('flexcrew://auth/callback');
  url.searchParams.set('code', code);
  url.searchParams.set('state', state);
  return url.toString();
}

/** A same-site path to return to after signing in. Anything else (another origin, `//host`, backslashes) is ignored. */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  return value.length <= 2000 ? value : null;
}
