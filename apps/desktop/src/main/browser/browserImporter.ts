/**
 * Browser data import facade. The work lives in `browserImport/`:
 * - `detect.ts`: installed browsers, profiles and their import capabilities.
 * - `chromiumCookies.ts`: macOS Keychain key derivation and cookie decryption.
 * - `sqlite.ts`: locked-database copies and the per-browser SQLite readers.
 * - `detectedImport.ts` / `fileImport.ts`: the two import workflows.
 *
 * This module binds them to the app's shared `browserProfileManager` so callers
 * keep a stable entry point.
 */
import type {
  BrowserImportFileRequest,
  BrowserImportRequest,
  BrowserImportResult,
} from '@flexcrew/core/types/browserProfiles.js';
import { browserProfileManager, type BrowserProfileManager } from './browserProfileManager.js';
import { importFromDetectedBrowser as importDetected } from './browserImport/detectedImport.js';
import { importBrowserDataFile as importFile } from './browserImport/fileImport.js';

export { detectInstalledBrowsers } from './browserImport/detect.js';

/** Import bookmarks, history, and/or cookies from a detected host browser profile. */
export function importFromDetectedBrowser(
  request: BrowserImportRequest,
  manager: BrowserProfileManager = browserProfileManager
): Promise<BrowserImportResult> {
  return importDetected(request, manager);
}

/** Import bookmarks (Netscape HTML) or cookies (JSON / Netscape cookies.txt) from an exported file. */
export function importBrowserDataFile(
  request: BrowserImportFileRequest,
  manager: BrowserProfileManager = browserProfileManager
): Promise<BrowserImportResult> {
  return importFile(request, manager);
}
