import { createHash, randomBytes } from 'node:crypto';
import type { Database } from '../../../core/ports/database.js';
import type { SecretBox } from '../../../core/ports/secretBox.js';

/** What the user configured for a connector, plus the tokens once it is connected. Stored encrypted. */
export interface OAuthState {
  authUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret?: string;
  scope?: string;
  accessToken?: string;
  refreshToken?: string;
  /** Epoch milliseconds. */
  expiresAt?: number;
}

export type OAuthStatus = 'none' | 'configured' | 'connected';
const REFRESH_MARGIN_MS = 60_000;
export const STATE_TTL_MINUTES = 10;

const base64Url = (buffer: Buffer): string => buffer.toString('base64url');

/** A fresh PKCE verifier and its S256 challenge (RFC 7636). */
export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(randomBytes(48));
  return { verifier, challenge: base64Url(createHash('sha256').update(verifier).digest()) };
}

export const newOAuthState = (): string => base64Url(randomBytes(24));

export function buildAuthorizationUrl(cfg: OAuthState, redirectUri: string, state: string, challenge: string): string {
  const url = new URL(cfg.authUrl);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (cfg.scope) url.searchParams.set('scope', cfg.scope);
  return url.toString();
}

export function oauthStatus(cfg: OAuthState | null): OAuthStatus {
  if (!cfg) return 'none';
  return cfg.accessToken ? 'connected' : 'configured';
}

interface TokenResponse { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string }

/** Calls the token endpoint (`authorization_code` or `refresh_token` grant) and returns the updated state. */
async function requestTokens(fetchImpl: typeof fetch, cfg: OAuthState, form: Record<string, string>, now: number): Promise<OAuthState> {
  const body = new URLSearchParams({ ...form, client_id: cfg.clientId, ...(cfg.clientSecret ? { client_secret: cfg.clientSecret } : {}) });
  const response = await fetchImpl(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => null)) as TokenResponse | null;
  if (!response.ok || !payload?.access_token) {
    throw new Error(payload?.error_description ?? payload?.error ?? `The token endpoint answered ${response.status}`);
  }
  return {
    ...cfg,
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? cfg.refreshToken,
    expiresAt: payload.expires_in ? now + payload.expires_in * 1000 : undefined,
  };
}

export const exchangeCode = (fetchImpl: typeof fetch, cfg: OAuthState, code: string, verifier: string, redirectUri: string, now = Date.now()): Promise<OAuthState> =>
  requestTokens(fetchImpl, cfg, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri }, now);

export const refreshTokens = (fetchImpl: typeof fetch, cfg: OAuthState, now = Date.now()): Promise<OAuthState> =>
  requestTokens(fetchImpl, cfg, { grant_type: 'refresh_token', refresh_token: cfg.refreshToken ?? '' }, now);

export const needsRefresh = (cfg: OAuthState, now = Date.now()): boolean =>
  Boolean(cfg.refreshToken && cfg.expiresAt && cfg.expiresAt - REFRESH_MARGIN_MS < now);

export function readOAuth(secretBox: SecretBox, stored: string | null): OAuthState | null {
  if (!stored) return null;
  try { return JSON.parse(secretBox.decrypt(stored)) as OAuthState; } catch { return null; }
}

export const writeOAuth = (secretBox: SecretBox, cfg: OAuthState): string => secretBox.encrypt(JSON.stringify(cfg));

/** The bearer token to use for a connector, refreshed (and saved) first when it is about to expire. Null when not connected. */
export async function currentAccessToken(
  db: Database, secretBox: SecretBox, fetchImpl: typeof fetch, connectorId: string, userId: string, stored: string | null, now = Date.now(),
): Promise<string | null> {
  let cfg = readOAuth(secretBox, stored);
  if (!cfg?.accessToken) return null;
  if (needsRefresh(cfg, now)) {
    try {
      cfg = await refreshTokens(fetchImpl, cfg, now);
      await db.query(`update public.connectors set oauth = $3, updated_at = now() where id = $1 and user_id = $2`, [connectorId, userId, writeOAuth(secretBox, cfg)]);
    } catch {
      return null; // The user has to reconnect.
    }
  }
  return cfg.accessToken ?? null;
}

/**
 * The redirect address of a sign-in must be https (or a local address) and on one of the app's own origins,
 * whether or not the request carries an Origin header. Returns the problem, or null when it is fine.
 */
export function redirectProblem(redirectUri: string, allowedOrigins: readonly string[]): string | null {
  let redirect: URL;
  try { redirect = new URL(redirectUri); } catch { return 'The redirect address is not valid'; }
  const local = ['localhost', '127.0.0.1'].includes(redirect.hostname);
  if (redirect.protocol !== 'https:' && !local) return 'The redirect address must use https';
  if (!allowedOrigins.includes(redirect.origin)) return 'The redirect address must be on this app';
  return null;
}

/**
 * Reads a stored PKCE verifier. New rows hold it encrypted; rows written before that (plaintext, at most
 * STATE_TTL_MINUTES old, and a payload has dots while a base64url verifier never does) are still accepted.
 */
export function readVerifier(secretBox: SecretBox, stored: string): string {
  if (!stored.includes('.')) return stored;
  try { return secretBox.decrypt(stored); } catch { return stored; }
}
