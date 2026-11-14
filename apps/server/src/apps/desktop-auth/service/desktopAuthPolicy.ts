import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const CODE_TTL_MS = 2 * 60_000;
export const SESSION_TTL_MS = 90 * 24 * 3600_000;
/** A token is never refreshed: it stops working this long after it was issued, however it is used. */
export const TOUCH_INTERVAL_MS = 3600_000;
export const TOKEN_PREFIX = 'fcd_';

/** Paths a desktop token may reach. Everything else needs the full web session (least privilege); in particular a
 * desktop token cannot list or revoke other devices' sessions, only sign itself out. */
const DESKTOP_ALLOWED = [/^\/sync(\/|$)/, /^\/auth\/me$/, /^\/desktop-auth\/logout$/];
export const desktopMayReach = (path: string): boolean => DESKTOP_ALLOWED.some((re) => re.test(path));

export const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');
export const sha256Base64Url = (value: string): string => createHash('sha256').update(value).digest('base64url');
export const newSecret = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export const newDesktopToken = (): string => `${TOKEN_PREFIX}${newSecret(32)}`;
export const isDesktopToken = (token: string): boolean => token.startsWith(TOKEN_PREFIX);

/** PKCE: the verifier the app kept must hash to the challenge it gave the browser. */
export function verifierMatches(challenge: string, verifier: string): boolean {
  const a = Buffer.from(sha256Base64Url(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}
