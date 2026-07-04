import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ApiError } from '../../core/errors/ApiError.js';

/** IPv4 ranges a public model endpoint must never resolve to: [network, prefix length]. */
const BLOCKED_V4: ReadonlyArray<readonly [number, number]> = [
  [0x00000000, 8], // "this" network, unspecified
  [0x0a000000, 8], // private
  [0x64400000, 10], // CGNAT
  [0x7f000000, 8], // loopback
  [0xa9fe0000, 16], // link-local, including cloud metadata (169.254.169.254)
  [0xac100000, 12], // private
  [0xc0000000, 24], // IETF protocol assignments
  [0xc0a80000, 16], // private
  [0xc6120000, 15], // benchmarking
  [0xe0000000, 4], // multicast
  [0xf0000000, 4], // reserved and broadcast
];

/** Dotted quad to a 32-bit number, or null if the text is not a plain IPv4 address. */
function parseIPv4(text: string): number | null {
  const parts = text.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) return null;
  return parts.reduce((value, part) => value * 256 + Number(part), 0);
}

/** Expands any IPv6 text form (compressed, embedded dotted quad, zone id) to eight 16-bit groups, or null. */
function parseIPv6(text: string): number[] | null {
  let address = text.split('%')[0]!.toLowerCase();
  const tail = address.slice(address.lastIndexOf(':') + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (v4 === null) return null;
    address = `${address.slice(0, address.length - tail.length)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const toGroups = (part: string): string[] => (part ? part.split(':') : []);
  const head = toGroups(halves[0]!);
  const rest = halves.length === 2 ? toGroups(halves[1]!) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

const isBlockedV4 = (value: number): boolean => BLOCKED_V4.some(([network, bits]) => value >>> (32 - bits) === network >>> (32 - bits));

/**
 * True for any address a public model endpoint must not reach: loopback, private, link-local (cloud metadata!),
 * CGNAT, multicast, reserved and unspecified ranges, including IPv4 hidden inside IPv6 (mapped, NAT64, 6to4)
 * in both dotted and hex notation. Text that is not an IP address at all is treated as private (fail closed).
 */
export function isPrivateAddress(address: string): boolean {
  if (!address.includes(':')) {
    const v4 = parseIPv4(address);
    return v4 === null || isBlockedV4(v4);
  }
  const groups = parseIPv6(address);
  if (!groups) return true;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  const embedded = (hi: number, lo: number): number => hi * 0x10000 + lo;
  if (groups.slice(0, 5).every((group) => group === 0) && (g5 === 0xffff || g5 === 0)) {
    // ::ffff:a.b.c.d (mapped), ::a.b.c.d (deprecated compatible), and :: / ::1 themselves.
    if (g5 === 0 && g6 === 0 && g7 <= 1) return true;
    return isBlockedV4(embedded(g6, g7));
  }
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return isBlockedV4(embedded(g6, g7)); // NAT64
  if (g0 === 0x2002) return isBlockedV4(embedded(g1, g2)); // 6to4
  return (g0 & 0xfe00) === 0xfc00 // unique local fc00::/7
    || (g0 & 0xffc0) === 0xfe80 // link-local fe80::/10
    || (g0 & 0xffc0) === 0xfec0 // deprecated site-local
    || (g0 & 0xff00) === 0xff00 // multicast
    || (g0 === 0x2001 && g1 === 0x0db8); // documentation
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
