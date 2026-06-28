import { createHash } from 'node:crypto';
import type {
  BrowserBookmark,
  BrowserCookieRecord,
} from '../../types/browserProfiles.js';

/** Chromium epoch starts at 1601-01-01T00:00:00Z; difference to Unix epoch in microseconds. */
const CHROMIUM_EPOCH_OFFSET_US = 11_644_473_600_000_000n;

/** Safari/CoreData epoch starts at 2001-01-01T00:00:00Z; difference to Unix epoch in seconds. */
const SAFARI_EPOCH_OFFSET_S = 978_307_200;

/**
 * Coerce a Chromium timestamp to a bigint without going through `Number`: values
 * are 17-digit microsecond counts, beyond `Number.MAX_SAFE_INTEGER`, so strings
 * (as stored in `Bookmarks` JSON) are parsed with `BigInt` directly.
 */
function toChromiumMicroseconds(raw: number | bigint | string): bigint {
  if (typeof raw === 'bigint') return raw;
  if (typeof raw === 'number') return BigInt(Math.trunc(raw));
  return BigInt(raw.trim());
}

/** Convert a Chromium WebKit timestamp (microseconds since 1601-01-01) to Unix epoch milliseconds. */
export function chromiumTimeToUnixMs(raw: number | bigint | string | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  try {
    const us = toChromiumMicroseconds(raw);
    if (us <= CHROMIUM_EPOCH_OFFSET_US) return 0;
    const unixMs = Number((us - CHROMIUM_EPOCH_OFFSET_US) / 1000n);
    return Number.isFinite(unixMs) && unixMs > 0 ? unixMs : 0;
  } catch {
    return 0;
  }
}

/** Convert a Chromium WebKit timestamp to Unix epoch seconds (for Electron `cookies.set`). */
export function chromiumTimeToUnixSeconds(raw: number | bigint | string | null | undefined): number | undefined {
  const ms = chromiumTimeToUnixMs(raw);
  if (ms <= 0) return undefined;
  return Math.floor(ms / 1000);
}

/** Convert a Safari CoreData timestamp (seconds since 2001-01-01) to Unix epoch milliseconds. */
export function safariTimeToUnixMs(raw: number | null | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.floor((raw + SAFARI_EPOCH_OFFSET_S) * 1000);
}

/** Validate and normalize an imported bookmark URL; rejects non-http(s) schemes like javascript:/file:. */
export function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Stable deterministic bookmark ID derived from URL so re-imports are idempotent. */
export function bookmarkIdForUrl(url: string): string {
  return `bm_${createHash('sha256').update(url).digest('hex').slice(0, 16)}`;
}

/**
 * Check whether a cookie domain or URL hostname matches any of the optional domain filters.
 * When `filters` is empty or undefined, every domain matches.
 */
export function matchesDomainFilters(domainOrUrl: string, filters?: readonly string[]): boolean {
  if (!filters || filters.length === 0) return true;
  let host = domainOrUrl.trim().toLowerCase();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return false;
    }
  }
  host = host.replace(/^\.+/, '');
  if (!host) return false;

  return filters.some((raw) => {
    const filter = raw.trim().toLowerCase().replace(/^\*?\./, '').replace(/^https?:\/\//, '').split('/')[0] ?? '';
    if (!filter) return false;
    return host === filter || host.endsWith(`.${filter}`);
  });
}

/** Shape of a node in Chromium's `Bookmarks` file. Fields are untrusted, so every one is type-checked before use. */
interface ChromiumBookmarkNode {
  type?: unknown;
  name?: unknown;
  url?: unknown;
  date_added?: unknown;
  children?: unknown;
}

/** Real bookmark trees are shallow; the cap only stops crafted files from exhausting the stack. */
const MAX_BOOKMARK_FOLDER_DEPTH = 64;

/** Accept only the timestamp representations Chromium writes. */
function asChromiumTime(raw: unknown): number | bigint | string | undefined {
  return typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'bigint' ? raw : undefined;
}

/** Parse a Chromium `Bookmarks` JSON file into normalized `BrowserBookmark` records. */
export function parseChromiumBookmarksJson(
  rawJson: string,
  sourceLabel?: string,
  domainFilters?: readonly string[]
): BrowserBookmark[] {
  let parsed: { roots?: Record<string, ChromiumBookmarkNode> };
  try {
    parsed = JSON.parse(rawJson) as { roots?: Record<string, ChromiumBookmarkNode> };
  } catch {
    return [];
  }

  const roots = parsed?.roots;
  if (!roots || typeof roots !== 'object') return [];

  const results: BrowserBookmark[] = [];
  const seen = new Set<string>();

  const walk = (node: ChromiumBookmarkNode | undefined, folderPath: string, depth: number) => {
    if (!node || typeof node !== 'object' || depth > MAX_BOOKMARK_FOLDER_DEPTH) return;
    const name = typeof node.name === 'string' ? node.name : '';
    if (node.type === 'url' && typeof node.url === 'string') {
      const normalized = normalizeHttpUrl(node.url);
      if (!normalized || seen.has(normalized)) return;
      if (!matchesDomainFilters(normalized, domainFilters)) return;
      seen.add(normalized);
      const createdAt = chromiumTimeToUnixMs(asChromiumTime(node.date_added)) || Date.now();
      results.push({
        id: bookmarkIdForUrl(normalized),
        title: (name || normalized).slice(0, 300),
        url: normalized,
        folder: folderPath.slice(0, 200),
        createdAt,
        source: sourceLabel,
      });
      return;
    }
    if (Array.isArray(node.children)) {
      const nextFolder = name ? (folderPath ? `${folderPath}/${name}` : name) : folderPath;
      for (const child of node.children as unknown[]) {
        walk(child as ChromiumBookmarkNode | undefined, nextFolder, depth + 1);
      }
    }
  };

  for (const root of Object.values(roots)) {
    walk(root, '', 0);
  }

  return results;
}

/**
 * Decode minimal HTML entities found in exported Netscape bookmark titles/URLs.
 * `&amp;` is decoded last so an escaped entity such as `&amp;lt;` yields the
 * literal text `&lt;` instead of being decoded twice.
 */
function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Parse a standard Netscape HTML bookmark export file (supported by Chrome, Safari, Firefox, Edge). */
export function parseNetscapeBookmarksHtml(
  html: string,
  sourceLabel?: string,
  domainFilters?: readonly string[]
): BrowserBookmark[] {
  const results: BrowserBookmark[] = [];
  const seen = new Set<string>();
  const folderStack: string[] = [];

  const lines = html.split(/\r?\n/);
  for (const line of lines) {
    const folderMatch = /<H3[^>]*>([^<]+)<\/H3>/i.exec(line);
    if (folderMatch) {
      folderStack.push(decodeHtmlEntities(folderMatch[1].trim()));
      continue;
    }
    if (/<\/DL>/i.test(line) && folderStack.length > 0) {
      folderStack.pop();
      continue;
    }

    const linkMatch = /<A\s+[^>]*HREF="([^"]+)"[^>]*>([^<]*)<\/A>/i.exec(line);
    if (!linkMatch) continue;
    const rawUrl = decodeHtmlEntities(linkMatch[1]);
    const normalized = normalizeHttpUrl(rawUrl);
    if (!normalized || seen.has(normalized)) continue;
    if (!matchesDomainFilters(normalized, domainFilters)) continue;

    const addDateMatch = /ADD_DATE="(\d+)"/i.exec(line);
    const createdAt = addDateMatch ? Number(addDateMatch[1]) * 1000 : Date.now();
    const title = decodeHtmlEntities(linkMatch[2].trim()) || normalized;
    seen.add(normalized);
    results.push({
      id: bookmarkIdForUrl(normalized),
      title: title.slice(0, 300),
      url: normalized,
      folder: folderStack.join('/').slice(0, 200),
      createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
      source: sourceLabel,
    });
  }

  return results;
}

function normalizeSameSite(raw: unknown): BrowserCookieRecord['sameSite'] {
  if (typeof raw !== 'string') return 'lax';
  const lower = raw.toLowerCase();
  if (lower === 'strict') return 'strict';
  if (lower === 'lax') return 'lax';
  if (lower === 'none' || lower === 'no_restriction') return 'no_restriction';
  return 'unspecified';
}

/**
 * Parse an exported cookie file in either:
 * - JSON array format (EditThisCookie, Cookie-Editor, etc.)
 * - Playwright `storageState` JSON (`{ cookies: [...] }`)
 * - Netscape `cookies.txt` tab-separated format
 */
export function parseCookieImportFile(
  content: string,
  domainFilters?: readonly string[]
): BrowserCookieRecord[] {
  const trimmed = content.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return parseCookieJson(trimmed, domainFilters);
  }
  // Pass the untrimmed text: trailing tabs on the last line carry an empty cookie value.
  return parseNetscapeCookiesTxt(content, domainFilters);
}

function parseCookieJson(
  rawJson: string,
  domainFilters?: readonly string[]
): BrowserCookieRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { cookies?: unknown[] }).cookies)
      ? (parsed as { cookies: unknown[] }).cookies
      : [];

  const cookies: BrowserCookieRecord[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const value = typeof obj.value === 'string' ? obj.value : '';
    const domain = typeof obj.domain === 'string' ? obj.domain.trim() : '';
    if (!name || !domain) continue;
    if (!matchesDomainFilters(domain, domainFilters)) continue;

    const rawExp =
      typeof obj.expirationDate === 'number'
        ? obj.expirationDate
        : typeof obj.expires === 'number'
          ? obj.expires
          : undefined;

    cookies.push({
      name: name.slice(0, 512),
      value: value.slice(0, 16384),
      domain: domain.slice(0, 255),
      path: typeof obj.path === 'string' && obj.path.startsWith('/') ? obj.path.slice(0, 2048) : '/',
      secure: Boolean(obj.secure),
      httpOnly: Boolean(obj.httpOnly),
      sameSite: normalizeSameSite(obj.sameSite),
      expirationDate: rawExp && rawExp > 0 ? rawExp : undefined,
    });
  }
  return cookies;
}

function parseNetscapeCookiesTxt(
  rawTxt: string,
  domainFilters?: readonly string[]
): BrowserCookieRecord[] {
  const cookies: BrowserCookieRecord[] = [];
  const lines = rawTxt.split(/\r?\n/);

  for (const line of lines) {
    // Tabs are never trimmed from the end: a trailing tab separates an empty value field.
    let body = line.trimStart().replace(/[ \r]+$/, '');
    if (!body.trim()) continue;

    let httpOnly = false;
    if (body.startsWith('#HttpOnly_')) {
      httpOnly = true;
      body = body.slice('#HttpOnly_'.length);
    } else if (body.startsWith('#')) {
      continue;
    }

    const parts = body.split('\t');
    if (parts.length < 7) continue;
    const [domain, _includeSubdomains, path, secureFlag, expiresRaw, name, value] = parts;
    if (!domain || !name) continue;
    if (!matchesDomainFilters(domain, domainFilters)) continue;

    const expiresNum = Number(expiresRaw);
    cookies.push({
      name: name.slice(0, 512),
      value: (value ?? '').slice(0, 16384),
      domain: domain.slice(0, 255),
      path: path && path.startsWith('/') ? path.slice(0, 2048) : '/',
      secure: secureFlag.toUpperCase() === 'TRUE',
      httpOnly,
      sameSite: 'lax',
      expirationDate: Number.isFinite(expiresNum) && expiresNum > 0 ? expiresNum : undefined,
    });
  }
  return cookies;
}
