import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  bookmarkIdForUrl,
  chromiumTimeToUnixMs,
  chromiumTimeToUnixSeconds,
  matchesDomainFilters,
  normalizeHttpUrl,
  safariTimeToUnixMs,
} from '@flexcrew/core/services/browser/browserImportParsers.js';
import type {
  BrowserBookmark,
  BrowserCookieRecord,
  BrowserHistoryEntry,
} from '@flexcrew/core/types/browserProfiles.js';
import { decryptMacChromiumCookieValue, mapChromiumSameSite } from './chromiumCookies.js';

/** Row caps keep one import bounded no matter how large the source profile is. */
const MAX_BOOKMARK_ROWS = 4000;
const MAX_HISTORY_ROWS = 3000;
const MAX_COOKIE_ROWS = 5000;

type Db = Database.Database;

/**
 * Copy a potentially locked SQLite database (plus optional -wal/-shm sidecars)
 * to a private temp directory, open it read-only, run `fn`, and clean up.
 * File copies are async so large profiles do not stall the Electron main process;
 * the queries themselves are row-capped and run synchronously.
 */
export async function withTempSqlite<T>(dbPath: string, fn: (db: Db) => T): Promise<T> {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'flexcrew-browser-import-'));
  const target = path.join(tmpDir, 'db.sqlite');
  try {
    await copyFile(dbPath, target);
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${dbPath}${suffix}`)) {
        try {
          await copyFile(`${dbPath}${suffix}`, `${target}${suffix}`);
        } catch {
          // Best-effort WAL copy
        }
      }
    }
    const db = new Database(target, { readonly: true, fileMustExist: true });
    try {
      return fn(db);
    } finally {
      db.close();
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

/** Shared mapping from a (url, title, visits, time) row to a history entry. */
function toHistoryEntries<R>(
  rows: R[],
  pick: (row: R) => { url: string; title?: string; visits?: number; visitedAt: number | undefined },
  domainFilters: string[] | undefined,
  source: string
): BrowserHistoryEntry[] {
  const history: BrowserHistoryEntry[] = [];
  for (const row of rows) {
    const { url: rawUrl, title, visits, visitedAt } = pick(row);
    const url = normalizeHttpUrl(rawUrl);
    if (!url || !matchesDomainFilters(url, domainFilters)) continue;
    history.push({
      url,
      title: (title || url).slice(0, 300),
      visitCount: visits || 1,
      lastVisitedAt: visitedAt || Date.now(),
      source,
    });
  }
  return history;
}

export function readFirefoxBookmarks(
  db: Db,
  domainFilters: string[] | undefined,
  source: string
): BrowserBookmark[] {
  const rows = db
    .prepare(
      `SELECT b.title AS title, p.url AS url, b.dateAdded AS dateAdded
       FROM moz_bookmarks b
       JOIN moz_places p ON b.fk = p.id
       WHERE b.type = 1 AND p.url IS NOT NULL
       LIMIT ${MAX_BOOKMARK_ROWS}`
    )
    .all() as Array<{ title?: string; url: string; dateAdded?: number }>;

  const bookmarks: BrowserBookmark[] = [];
  for (const row of rows) {
    const url = normalizeHttpUrl(row.url);
    if (!url || !matchesDomainFilters(url, domainFilters)) continue;
    bookmarks.push({
      id: bookmarkIdForUrl(url),
      title: (row.title || url).slice(0, 300),
      url,
      folder: 'Firefox',
      // Firefox stores microseconds.
      createdAt: row.dateAdded ? Math.floor(row.dateAdded / 1000) : Date.now(),
      source,
    });
  }
  return bookmarks;
}

export function readFirefoxHistory(
  db: Db,
  domainFilters: string[] | undefined,
  source: string
): BrowserHistoryEntry[] {
  const rows = db
    .prepare(
      `SELECT url, title, visit_count, last_visit_date
       FROM moz_places
       WHERE url IS NOT NULL AND visit_count > 0
       ORDER BY last_visit_date DESC
       LIMIT ${MAX_HISTORY_ROWS}`
    )
    .all() as Array<{ url: string; title?: string; visit_count?: number; last_visit_date?: number }>;
  return toHistoryEntries(
    rows,
    (row) => ({
      url: row.url,
      title: row.title,
      visits: row.visit_count,
      visitedAt: row.last_visit_date ? Math.floor(row.last_visit_date / 1000) : undefined,
    }),
    domainFilters,
    source
  );
}

export function readFirefoxCookies(db: Db, domainFilters: string[] | undefined): BrowserCookieRecord[] {
  const rows = db
    .prepare(
      `SELECT name, value, host, path, expiry, isSecure, isHttpOnly, sameSite
       FROM moz_cookies
       LIMIT ${MAX_COOKIE_ROWS}`
    )
    .all() as Array<{
      name: string;
      value: string;
      host: string;
      path: string;
      expiry?: number;
      isSecure?: number;
      isHttpOnly?: number;
      sameSite?: number;
    }>;

  const cookies: BrowserCookieRecord[] = [];
  for (const row of rows) {
    if (!row.host || !row.name) continue;
    if (!matchesDomainFilters(row.host, domainFilters)) continue;
    cookies.push({
      name: row.name,
      value: row.value ?? '',
      domain: row.host,
      path: row.path || '/',
      secure: Boolean(row.isSecure),
      httpOnly: Boolean(row.isHttpOnly),
      sameSite: mapChromiumSameSite(row.sameSite),
      expirationDate: row.expiry && row.expiry > 0 ? row.expiry : undefined,
    });
  }
  return cookies;
}

export function readSafariHistory(
  db: Db,
  domainFilters: string[] | undefined,
  source: string
): BrowserHistoryEntry[] {
  const rows = db
    .prepare(
      `SELECT i.url AS url, v.title AS title, i.visit_count AS visit_count, MAX(v.visit_time) AS last_visit
       FROM history_items i
       LEFT JOIN history_visits v ON v.history_item = i.id
       GROUP BY i.id
       ORDER BY last_visit DESC
       LIMIT ${MAX_HISTORY_ROWS}`
    )
    .all() as Array<{ url: string; title?: string; visit_count?: number; last_visit?: number }>;
  return toHistoryEntries(
    rows,
    (row) => ({
      url: row.url,
      title: row.title,
      visits: row.visit_count,
      visitedAt: safariTimeToUnixMs(row.last_visit),
    }),
    domainFilters,
    source
  );
}

export function readChromiumHistory(
  db: Db,
  domainFilters: string[] | undefined,
  source: string
): BrowserHistoryEntry[] {
  const rows = db
    .prepare(
      `SELECT url, title, visit_count, last_visit_time
       FROM urls
       WHERE url IS NOT NULL
       ORDER BY last_visit_time DESC
       LIMIT ${MAX_HISTORY_ROWS}`
    )
    .all() as Array<{ url: string; title?: string; visit_count?: number; last_visit_time?: number }>;
  return toHistoryEntries(
    rows,
    (row) => ({
      url: row.url,
      title: row.title,
      visits: row.visit_count,
      visitedAt: chromiumTimeToUnixMs(row.last_visit_time),
    }),
    domainFilters,
    source
  );
}

/** Chromium cookie DB schema version (`meta.version`); 0 when unknown. */
function readChromiumCookieDbVersion(db: Db): number {
  try {
    const metaRow = db.prepare(`SELECT value FROM meta WHERE key = 'version'`).get() as
      | { value?: string }
      | undefined;
    return Number(metaRow?.value || 0);
  } catch {
    return 0;
  }
}

export interface ChromiumCookieReadResult {
  cookies: BrowserCookieRecord[];
  /** Encrypted cookies that could not be decrypted (no key, or an unsupported scheme). */
  skippedEncrypted: number;
}

/**
 * Read Chromium cookies, decrypting `encrypted_value` with `macKey` when given.
 * Without a key only plaintext cookies are returned.
 */
export function readChromiumCookies(
  db: Db,
  domainFilters: string[] | undefined,
  macKey: Buffer | null
): ChromiumCookieReadResult {
  const stripDomainHash = readChromiumCookieDbVersion(db) >= 24;
  const rows = db
    .prepare(
      `SELECT host_key, name, value, encrypted_value, path, expires_utc, is_secure, is_httponly, samesite
       FROM cookies
       LIMIT ${MAX_COOKIE_ROWS}`
    )
    .all() as Array<{
      host_key: string;
      name: string;
      value: string;
      encrypted_value: Buffer;
      path: string;
      expires_utc: number;
      is_secure: number;
      is_httponly: number;
      samesite: number;
    }>;

  const cookies: BrowserCookieRecord[] = [];
  let skippedEncrypted = 0;
  for (const row of rows) {
    if (!row.host_key || !row.name) continue;
    if (!matchesDomainFilters(row.host_key, domainFilters)) continue;

    let cookieValue = row.value || '';
    if (!cookieValue && row.encrypted_value && row.encrypted_value.length > 0) {
      const decrypted = macKey
        ? decryptMacChromiumCookieValue(row.encrypted_value, macKey, stripDomainHash)
        : null;
      if (decrypted === null) {
        skippedEncrypted++;
        continue;
      }
      cookieValue = decrypted;
    }

    cookies.push({
      name: row.name,
      value: cookieValue,
      domain: row.host_key,
      path: row.path || '/',
      secure: Boolean(row.is_secure),
      httpOnly: Boolean(row.is_httponly),
      sameSite: mapChromiumSameSite(row.samesite),
      expirationDate: chromiumTimeToUnixSeconds(row.expires_utc),
    });
  }
  return { cookies, skippedEncrypted };
}
