import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { BrowserEngine } from '../../../types/backgroundBrowser.js';

/** A URL the background browser may be asked to load. */
export interface BrowserTarget {
  url: string;
  /** Lower-case hostname (IPv6 without brackets). */
  host: string;
  /** The address is on this computer or a private network, so it needs its own approval. */
  local: boolean;
}

export class BrowserUrlError extends Error {}

const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa'];

function ipv4IsLocal(address: string): boolean {
  const [a, b] = address.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, including cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224 // multicast and reserved
  );
}

function ipv6IsLocal(address: string): boolean {
  const text = address.toLowerCase();
  if (text === '::' || text === '::1') return true;
  // IPv4-mapped addresses carry an IPv4 address that must pass the same test.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (mapped) return ipv4IsLocal(mapped[1]);
  if (text.startsWith('::ffff:')) return true; // hex-form mapped addresses: refuse rather than decode
  const first = parseInt(text.split(':')[0] || '0', 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80; // unique-local, link-local
}

/** Whether an IP address literal points at this computer or a private network. */
export function isLocalAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return ipv4IsLocal(address);
  if (version === 6) return ipv6IsLocal(address);
  return false;
}

/** Whether a hostname is local by its name or literal address alone (no DNS). */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(host)) return isLocalAddress(host);
  // A name without a dot can only be resolved on the local network.
  return host === 'localhost' || !host.includes('.') || LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/**
 * Parse a URL for the background browser. Only http and https are loadable: `file:`, `chrome:`,
 * `data:`, `javascript:` and app protocols would read local files or run code. URLs that embed a
 * user name or password are refused so credentials never travel in an address.
 *
 * The WHATWG parser normalises unusual IPv4 spellings (decimal, hex, short forms), so
 * `http://2130706433/` is seen as `127.0.0.1`.
 */
export function parseBrowserUrl(raw: string): BrowserTarget {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new BrowserUrlError('That is not a valid web address. Give a full http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BrowserUrlError('Only http:// and https:// pages can be opened.');
  }
  if (parsed.username || parsed.password) {
    throw new BrowserUrlError('Web addresses that contain a user name or password are not allowed.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) throw new BrowserUrlError('The web address has no host.');
  return { url: parsed.toString(), host, local: isLocalHostname(host) };
}

type Resolve = (host: string) => Promise<readonly string[]>;

const systemResolve: Resolve = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

/**
 * Like `parseBrowserUrl`, but a public-looking name that resolves to a local address also counts
 * as local, so a DNS record cannot point the browser at the user's machine unnoticed. A name that
 * does not resolve is left as it is: the navigation will simply fail.
 */
export async function classifyBrowserUrl(raw: string, resolve: Resolve = systemResolve): Promise<BrowserTarget> {
  const target = parseBrowserUrl(raw);
  if (target.local || isIP(target.host)) return target;
  try {
    const addresses = await resolve(target.host);
    return addresses.some(isLocalAddress) ? { ...target, local: true } : target;
  } catch {
    return target;
  }
}

/** Approval text: the user sees exactly where the background browser is about to go. */
export function describeBrowserOpen(
  target: BrowserTarget,
  reason: 'first-open' | 'local-address',
  engine: BrowserEngine = 'built-in'
): string {
  return [
    reason === 'local-address'
      ? `Let the agent open an address on this computer or your local network in ${engine === 'chrome' ? 'your own Chrome' : 'the in-app browser'}.`
      : engine === 'chrome'
      ? 'Let the agent use your own Chrome for this chat, in a tab of the FlexCrew group. Sites where you are signed in open with your account. Choose the Embedded Browser in Settings → Browser & network to keep the agent out of your Chrome.'
      : "Let the agent use FlexCrew's in-app browser in the background for this chat. Nothing opens on screen; open the Browser pane at any time to see the page. It is not your own Chrome.",
    `Address: ${target.url}`,
    `Site: ${target.host}`,
    reason === 'local-address'
      ? 'Local addresses can expose development servers and devices on your network. Allow only if you expect the agent to use this one.'
      : 'After this, the agent can browse public sites in this chat without asking again. Local addresses always ask.',
  ].join('\n');
}

const RESOLUTION_TTL_MS = 60_000;
const MAX_CACHED_HOSTS = 500;

/**
 * Decides, for every request a background page makes (documents, redirects, scripts, fetches),
 * whether it may leave for its host. This is the second layer behind the approval on `open`: a
 * public page must not be able to reach the user's machine or network by redirecting or fetching.
 * Name lookups are cached briefly so the check does not slow page loads.
 */
export class LocalRequestGuard {
  private readonly cache = new Map<string, { local: boolean; at: number }>();

  constructor(
    private readonly resolve: Resolve = systemResolve,
    private readonly now: () => number = Date.now
  ) {}

  /** True when the request must be cancelled. Non-network schemes (data:, blob:, about:) are not network access. */
  async blocks(requestUrl: string, isLocalHostAllowed: (host: string) => boolean): Promise<boolean> {
    let parsed: URL;
    try {
      parsed = new URL(requestUrl);
    } catch {
      return true;
    }
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) {
      // Local files and browser-internal pages are never reachable from a background page.
      return ['file:', 'chrome:', 'devtools:', 'view-source:'].includes(parsed.protocol);
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!(await this.isLocal(host))) return false;
    return !isLocalHostAllowed(host);
  }

  private async isLocal(host: string): Promise<boolean> {
    if (isLocalHostname(host)) return true;
    if (isIP(host)) return false;
    const cached = this.cache.get(host);
    if (cached && this.now() - cached.at < RESOLUTION_TTL_MS) return cached.local;
    let local = false;
    try {
      local = (await this.resolve(host)).some(isLocalAddress);
    } catch {
      // An unresolvable name cannot reach anything.
    }
    if (this.cache.size >= MAX_CACHED_HOSTS) this.cache.clear();
    this.cache.set(host, { local, at: this.now() });
    return local;
  }
}
