import type { BrowserImportResult } from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserProfileManager } from '../browserProfileManager.js';

/** A result with every counter at zero; callers fill in what they imported. */
export function emptyImportResult(): BrowserImportResult {
  return {
    bookmarksImported: 0,
    historyImported: 0,
    cookiesImported: 0,
    cookiesSkippedEncrypted: 0,
    cookiesFailed: 0,
    warnings: [],
  };
}

/** Fail before reading any browser data when the import target profile does not exist. */
export function requireTargetProfile(manager: BrowserProfileManager, profileId: string): void {
  if (!manager.store.getProfile(profileId)) {
    throw new Error(`Browser profile not found: ${profileId}`);
  }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
