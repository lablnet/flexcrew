import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ApiError } from '../../core/errors/ApiError.js';

/** True for loopback, private, link-local (cloud metadata!), CGNAT and unspecified addresses. */
export function isPrivateAddress(address: string): boolean {
  if (address.includes(':')) {
    const lower = address.toLowerCase();
    if (lower.startsWith('::ffff:')) return isPrivateAddress(lower.slice(7));
    return lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  const [a = 0, b = 0] = address.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/**
 * SSRF guard for user-supplied model endpoints. The server will call these URLs, so they must
 * resolve to public hosts (checked at use time, after DNS, to defeat rebinding at save time).
 */
export async function assertSafeModelUrl(rawUrl: string, allowPrivate: boolean): Promise<URL> {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw ApiError.badRequest('Base URL is not a valid URL'); }
  if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) {
    throw ApiError.badRequest('Base URL must use https');
  }
  if (url.username || url.password) throw ApiError.badRequest('Base URL must not contain credentials');
  if (allowPrivate) return url;

  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((entry) => entry.address);
  if (!addresses.length) throw ApiError.badRequest('Base URL host could not be resolved');
  if (addresses.some(isPrivateAddress)) throw ApiError.badRequest('Base URL must point to a public host');
  return url;
}
