import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseChromiumBookmarksJson } from '@flexcrew/core/services/browser/browserImportParsers.js';
import type {
  BrowserImportRequest,
  BrowserImportResult,
  DetectedBrowserProfile,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserProfileManager } from '../browserProfileManager.js';
import { deriveMacChromiumCookieKey } from './chromiumCookies.js';
import { detectInstalledBrowsers, findChromiumCookieDb, getChromiumVendorSpecs } from './detect.js';
import { emptyImportResult, errorMessage, requireTargetProfile } from './importResult.js';
import {
  readChromiumCookies,
  readChromiumHistory,
  readFirefoxBookmarks,
  readFirefoxCookies,
  readFirefoxHistory,
  readSafariHistory,
  withTempSqlite,
} from './sqlite.js';

/**
 * Chromium's Bookmarks JSON is normally a few MB; anything far larger is not a
 * real bookmarks file (or would block the main process while parsing), so skip it.
 */
const MAX_CHROMIUM_BOOKMARKS_BYTES = 50 * 1024 * 1024;

/** Everything one vendor importer needs; `result` is filled in place. */
interface ImportContext {
  request: BrowserImportRequest;
  detected: DetectedBrowserProfile;
  manager: BrowserProfileManager;
  sourceLabel: string;
  result: BrowserImportResult;
}

async function importFirefox(ctx: ImportContext): Promise<void> {
  const { request, detected, manager, sourceLabel, result } = ctx;
  const placesPath = path.join(detected.profileDir, 'places.sqlite');
  if (existsSync(placesPath) && (request.includeBookmarks || request.includeHistory)) {
    try {
      await withTempSqlite(placesPath, (db) => {
        if (request.includeBookmarks) {
          const bookmarks = readFirefoxBookmarks(db, request.domainFilters, sourceLabel);
          result.bookmarksImported = manager.store.mergeBookmarks(request.targetProfileId, bookmarks);
        }
        if (request.includeHistory) {
          const history = readFirefoxHistory(db, request.domainFilters, sourceLabel);
          result.historyImported = manager.store.mergeHistory(request.targetProfileId, history);
        }
      });
    } catch (err) {
      result.warnings.push(`Could not read Firefox places database: ${errorMessage(err)}`);
    }
  }

  if (!request.includeCookies) return;
  const cookiesPath = path.join(detected.profileDir, 'cookies.sqlite');
  if (!existsSync(cookiesPath)) return;
  try {
    const cookies = await withTempSqlite(cookiesPath, (db) =>
      readFirefoxCookies(db, request.domainFilters)
    );
    const res = await manager.importCookies(request.targetProfileId, cookies);
    result.cookiesImported = res.imported;
    result.cookiesFailed = res.failed;
  } catch (err) {
    result.warnings.push(`Could not import Firefox cookies: ${errorMessage(err)}`);
  }
}

async function importSafari(ctx: ImportContext): Promise<void> {
  const { request, detected, manager, sourceLabel, result } = ctx;
  if (request.includeHistory) {
    const historyDb = path.join(detected.profileDir, 'History.db');
    if (existsSync(historyDb)) {
      try {
        const history = await withTempSqlite(historyDb, (db) =>
          readSafariHistory(db, request.domainFilters, sourceLabel)
        );
        result.historyImported = manager.store.mergeHistory(request.targetProfileId, history);
      } catch {
        result.warnings.push(
          'macOS denied access to Safari History.db. Grant Full Disk Access to FlexCrew in System Settings → Privacy & Security, or use File Import.'
        );
      }
    }
  }
  if (request.includeBookmarks || request.includeCookies) {
    result.warnings.push(
      'For Safari bookmarks, export them via Safari → File → Export → Bookmarks and use File Import.'
    );
  }
}

async function importChromiumBookmarks(ctx: ImportContext): Promise<void> {
  const { request, detected, manager, sourceLabel, result } = ctx;
  const bookmarksPath = path.join(detected.profileDir, 'Bookmarks');
  if (!existsSync(bookmarksPath)) return;
  try {
    const { size } = await stat(bookmarksPath);
    if (size > MAX_CHROMIUM_BOOKMARKS_BYTES) {
      result.warnings.push(
        `Skipped bookmarks: the Bookmarks file is ${Math.round(size / (1024 * 1024))} MB, larger than the 50 MB import limit.`
      );
      return;
    }
    const raw = await readFile(bookmarksPath, 'utf8');
    const bookmarks = parseChromiumBookmarksJson(raw, sourceLabel, request.domainFilters);
    result.bookmarksImported = manager.store.mergeBookmarks(request.targetProfileId, bookmarks);
  } catch (err) {
    result.warnings.push(`Could not read bookmarks: ${errorMessage(err)}`);
  }
}

async function importChromiumHistory(ctx: ImportContext): Promise<void> {
  const { request, detected, manager, sourceLabel, result } = ctx;
  const historyPath = path.join(detected.profileDir, 'History');
  if (!existsSync(historyPath)) return;
  try {
    const history = await withTempSqlite(historyPath, (db) =>
      readChromiumHistory(db, request.domainFilters, sourceLabel)
    );
    result.historyImported = manager.store.mergeHistory(request.targetProfileId, history);
  } catch (err) {
    result.warnings.push(`Could not read history database: ${errorMessage(err)}`);
  }
}

/**
 * Obtain the cookie decryption key where the OS allows it (macOS Keychain only).
 * Elsewhere, or when access is denied, explain why only plaintext cookies import.
 */
async function chromiumCookieKey(ctx: ImportContext): Promise<Buffer | null> {
  const spec = getChromiumVendorSpecs().find((s) => s.vendor === ctx.detected.vendor);
  if (process.platform === 'darwin' && spec?.keychainService) {
    try {
      return await deriveMacChromiumCookieKey(spec.keychainService, spec.keychainAccount);
    } catch {
      ctx.result.warnings.push(
        `Keychain access to "${spec.keychainService}" was denied or unavailable. Only unencrypted cookies (if any) will be imported.`
      );
      return null;
    }
  }
  ctx.result.warnings.push(
    process.platform === 'win32'
      ? 'Windows Chrome/Edge uses App-Bound Encryption (v20) which blocks third-party cookie decryption. Use the Connected Chrome Extension or File Import instead.'
      : 'Linux encrypted Chromium cookies cannot be decrypted directly. Use the Connected Chrome Extension or File Import instead.'
  );
  return null;
}

async function importChromiumCookies(ctx: ImportContext): Promise<void> {
  const { request, detected, manager, result } = ctx;
  const cookiesDb = findChromiumCookieDb(detected.profileDir);
  if (!cookiesDb) return;
  const macKey = await chromiumCookieKey(ctx);
  try {
    const { cookies, skippedEncrypted } = await withTempSqlite(cookiesDb, (db) =>
      readChromiumCookies(db, request.domainFilters, macKey)
    );
    result.cookiesSkippedEncrypted = skippedEncrypted;
    if (cookies.length > 0) {
      const res = await manager.importCookies(request.targetProfileId, cookies);
      result.cookiesImported = res.imported;
      result.cookiesFailed = res.failed;
    }
  } catch (err) {
    result.warnings.push(`Could not read cookies database: ${errorMessage(err)}`);
  }
}

/** Chromium family (Chrome, Arc, Brave, Edge, Vivaldi, Chromium). */
async function importChromium(ctx: ImportContext): Promise<void> {
  if (ctx.request.includeBookmarks) await importChromiumBookmarks(ctx);
  if (ctx.request.includeHistory) await importChromiumHistory(ctx);
  if (ctx.request.includeCookies) await importChromiumCookies(ctx);
}

/** Import bookmarks, history, and/or cookies from a detected host browser profile. */
export async function importFromDetectedBrowser(
  request: BrowserImportRequest,
  manager: BrowserProfileManager
): Promise<BrowserImportResult> {
  requireTargetProfile(manager, request.targetProfileId);
  const detected = detectInstalledBrowsers().find(
    (p) => p.vendor === request.vendor && p.profileId === request.profileId
  );
  if (!detected) {
    throw new Error(`Browser profile not found (${request.vendor} / ${request.profileId}).`);
  }

  const ctx: ImportContext = {
    request,
    detected,
    manager,
    sourceLabel: `${detected.vendorLabel} (${detected.profileName})`,
    result: emptyImportResult(),
  };
  if (detected.vendor === 'firefox') await importFirefox(ctx);
  else if (detected.vendor === 'safari') await importSafari(ctx);
  else await importChromium(ctx);
  return ctx.result;
}
