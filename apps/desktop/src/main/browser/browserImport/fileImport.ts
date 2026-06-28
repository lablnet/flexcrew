import {
  parseCookieImportFile,
  parseNetscapeBookmarksHtml,
} from '@flexcrew/core/services/browser/browserImportParsers.js';
import type {
  BrowserImportFileRequest,
  BrowserImportResult,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserProfileManager } from '../browserProfileManager.js';
import { emptyImportResult, requireTargetProfile } from './importResult.js';

/** Import bookmarks (Netscape HTML) or cookies (JSON / Netscape cookies.txt) from an exported file. */
export async function importBrowserDataFile(
  request: BrowserImportFileRequest,
  manager: BrowserProfileManager
): Promise<BrowserImportResult> {
  requireTargetProfile(manager, request.targetProfileId);
  const result = emptyImportResult();

  if (request.kind === 'bookmarks-html') {
    const bookmarks = parseNetscapeBookmarksHtml(
      request.content,
      request.sourceLabel || 'Bookmark file',
      request.domainFilters
    );
    if (bookmarks.length === 0) {
      result.warnings.push('No valid http(s) bookmarks were found in the uploaded file.');
    }
    result.bookmarksImported = manager.store.mergeBookmarks(request.targetProfileId, bookmarks);
    return result;
  }

  const cookies = parseCookieImportFile(request.content, request.domainFilters);
  if (cookies.length === 0) {
    result.warnings.push('No valid cookies were found in the uploaded file.');
    return result;
  }

  const { imported, failed } = await manager.importCookies(request.targetProfileId, cookies);
  result.cookiesImported = imported;
  result.cookiesFailed = failed;
  return result;
}
