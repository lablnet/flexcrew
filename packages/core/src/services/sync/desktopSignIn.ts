import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** How long the browser may take before the app stops expecting it. */
export const SIGN_IN_TTL_MS = 10 * 60_000;

export interface DesktopToken { token: string; expiresAt: string }

export interface DesktopSignInDeps {
  /** The web app's origin, e.g. `https://app.example.com`. Plain http is allowed only for localhost. */
  webUrl: string;
  /** Trades the one-time code and the secret verifier for a token (POST /api/desktop-auth/token). */
  exchange(code: string, verifier: string, deviceName: string): Promise<DesktopToken>;
  deviceName: string;
  now?: () => number;
  random?: (bytes: number) => Buffer;
}

export type SignInResult =
  | { status: 'signed-in'; token: DesktopToken }
  /** No sign-in is waiting, the state did not match, or it expired: nothing happened. */
  | { status: 'ignored' }
  | { status: 'failed'; message: string };

export class SignInConfigError extends Error {}

const b64url = (buf: Buffer): string => buf.toString('base64url');

/** An address this app may talk to with a token: https, or http only on this computer. Anything else (or one with a password in it) is refused. */
export function isSecureAddress(address: string): boolean {
  let base: URL;
  try { base = new URL(address); } catch { return false; }
  const local = base.hostname === 'localhost' || base.hostname === '127.0.0.1' || base.hostname === '[::1]';
  return (base.protocol === 'https:' || (base.protocol === 'http:' && local)) && !base.username && !base.password;
}

/** The page the browser opens must be the web app itself: https, or http only on this computer. */
export function connectUrl(webUrl: string, challenge: string, state: string): string {
  if (!isSecureAddress(webUrl)) throw new SignInConfigError(URL.canParse(webUrl) ? 'The web app address must use https.' : 'The web app address is not valid.');
  const base = new URL(webUrl);
  const url = new URL('/desktop/connect', base.origin);
  url.searchParams.set('challenge', challenge);
  url.searchParams.set('state', state);
  return url.toString();
}

/**
 * "Continue in browser": the app makes a secret (verifier) and gives the browser only its hash (challenge) plus a
 * random state. The browser comes back with a one-time code through `flexcrew://auth/callback`; the app accepts it
 * only if the state matches the sign-in it started and then proves it started it by sending the verifier. A copied
 * link therefore signs nobody in. One sign-in waits at a time; starting another replaces it.
 */
export class DesktopSignIn {
  private pending: { verifier: string; state: string; expiresAt: number } | null = null;
  private readonly now: () => number;
  private readonly random: (bytes: number) => Buffer;

  constructor(private readonly deps: DesktopSignInDeps) {
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? randomBytes;
  }

  /** Whether a sign-in is waiting for the browser (the UI shows "Waiting for browser…"). */
  get waiting(): boolean { return !!this.pending && this.pending.expiresAt > this.now(); }

  /** Starts a sign-in and returns the address to open in the user's browser. */
  begin(): string {
    const verifier = b64url(this.random(32));
    const state = b64url(this.random(24));
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const url = connectUrl(this.deps.webUrl, challenge, state);
    this.pending = { verifier, state, expiresAt: this.now() + SIGN_IN_TTL_MS };
    return url;
  }

  cancel(): void { this.pending = null; }

  async complete(code: string, state: string): Promise<SignInResult> {
    const pending = this.pending;
    if (!pending || pending.expiresAt <= this.now() || !sameText(pending.state, state)) return { status: 'ignored' };
    this.pending = null; // single use, whatever happens next
    try {
      return { status: 'signed-in', token: await this.deps.exchange(code, pending.verifier, this.deps.deviceName) };
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : 'Sign-in failed.' };
    }
  }
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
