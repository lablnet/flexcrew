import type { IpcHandle } from './ipcTypes.js';
import { dialog, type BrowserWindow } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import {
  BrowserBackendModeSchema,
  BrowserImportFileRequestSchema,
  BrowserImportRequestSchema,
  SitePermissionPolicySchema,
} from '@flexcrew/core/types/browserProfiles.js';
import { browserProfileManager } from '../browser/browserProfileManager.js';
import {
  detectInstalledBrowsers,
  importBrowserDataFile,
  importFromDetectedBrowser,
} from '../browser/browserImporter.js';
import { chromeBridgeServer } from '../browser/chromeBridgeServer.js';
import {
  installChromeNativeHost,
  uninstallChromeNativeHost,
} from '../browser/chromeNativeHostInstaller.js';
import { dataHubBrowser } from '../browser/datahubBrowser.js';
import { parentFromEvent } from '../dialogUtils.js';

/** Autocomplete suggestions: default 8, never fewer than 1 or more than 25. */
const AUTOCOMPLETE_DEFAULT_LIMIT = 8;
const AUTOCOMPLETE_MAX_LIMIT = 25;

function clampAutocompleteLimit(limit: unknown): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return AUTOCOMPLETE_DEFAULT_LIMIT;
  return Math.min(AUTOCOMPLETE_MAX_LIMIT, Math.max(1, Math.trunc(limit)));
}


/** Register IPC handlers for browser profiles, bookmarks, history, data import, site permissions, and Chrome bridge. */
export function registerBrowserHandlers(
  handle: IpcHandle,
  getPrimaryWindow?: () => BrowserWindow | null
): void {
  // Broadcast live Chrome Extension Bridge status updates to the renderer window.
  chromeBridgeServer.subscribe((status) => {
    const win = getPrimaryWindow?.();
    if (win && !win.isDestroyed()) {
      win.webContents.send('browser:chrome-bridge-status', status);
    }
  });

  /** Optional profile id from the renderer; bookmarks/history in snapshots are scoped to it. */
  const optionalProfileId = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined;
  const requireProfileId = (value: unknown): string => {
    const id = optionalProfileId(value);
    if (!id) throw new Error('Profile ID is required.');
    return id;
  };

  // --- Profiles & Backend Mode ---
  // From the layer above a browser page; which chat it covers is known by the browser service.
  handle('agent-overlay:take-control', (event) => dataHubBrowser.takeControlFromOverlay(event.sender.id));
  handle('browser:get-snapshot', (_event, profileId?: unknown) =>
    browserProfileManager.store.getSnapshot(optionalProfileId(profileId))
  );

  handle('browser:set-backend-mode', (_event, mode: unknown) => {
    const parsed = BrowserBackendModeSchema.parse(mode);
    const snapshot = browserProfileManager.store.setBackendMode(parsed);
    dataHubBrowser.publishActiveState();
    return snapshot;
  });

  /**
   * With `sessionName`: switch only that chat's browser to the profile.
   * Without: change the default profile used by chats that have not chosen one.
   */
  handle('browser:set-active-profile', async (_event, rawProfileId: unknown, sessionName?: unknown) => {
    const profileId = requireProfileId(rawProfileId);
    if (typeof sessionName === 'string' && sessionName) {
      await dataHubBrowser.switchProfile(sessionName, profileId);
      return browserProfileManager.store.getSnapshot(profileId);
    }
    const snapshot = browserProfileManager.store.setActiveProfile(profileId);
    dataHubBrowser.publishActiveState();
    return snapshot;
  });

  handle('browser:create-profile', (_event, name: string) => {
    browserProfileManager.store.createProfile(String(name ?? ''));
    return browserProfileManager.store.getSnapshot();
  });

  handle('browser:delete-profile', async (_event, rawProfileId: unknown) => {
    const profileId = requireProfileId(rawProfileId);
    browserProfileManager.store.assertDeletable(profileId);
    dataHubBrowser.closeProfileSessions(profileId);
    await browserProfileManager.deleteProfile(profileId);
    dataHubBrowser.publishActiveState();
    return browserProfileManager.store.getSnapshot();
  });

  // --- Cookies ---
  handle('browser:list-cookie-domains', (_event, profileId: string) =>
    browserProfileManager.listCookieDomains(String(profileId ?? ''))
  );

  handle('browser:clear-cookies', (_event, profileId: string, domain?: string) =>
    browserProfileManager.clearCookies(
      String(profileId ?? ''),
      typeof domain === 'string' && domain.trim() ? domain.trim() : undefined
    )
  );

  // --- Bookmarks & History (each profile has its own) ---
  handle(
    'browser:add-bookmark',
    (_event, rawProfileId: unknown, url: string, title?: string, folder?: string) => {
      const profileId = requireProfileId(rawProfileId);
      browserProfileManager.store.addBookmark(
        profileId,
        String(url ?? ''),
        typeof title === 'string' ? title : undefined,
        typeof folder === 'string' ? folder : ''
      );
      return browserProfileManager.store.getSnapshot(profileId);
    }
  );

  handle('browser:remove-bookmark', (_event, rawProfileId: unknown, idOrUrl: string) =>
    browserProfileManager.store.removeBookmark(requireProfileId(rawProfileId), String(idOrUrl ?? ''))
  );

  handle('browser:clear-history', (_event, rawProfileId: unknown) =>
    browserProfileManager.store.clearHistory(requireProfileId(rawProfileId))
  );

  handle('browser:autocomplete', (_event, rawProfileId: unknown, query: string, limit?: unknown) =>
    browserProfileManager.store.autocomplete(
      requireProfileId(rawProfileId),
      String(query ?? ''),
      clampAutocompleteLimit(limit)
    )
  );

  // --- Site Permissions ---
  handle('browser:set-site-permission', (_event, pattern: string, policy: unknown) => {
    const parsedPolicy = SitePermissionPolicySchema.parse(policy);
    const snapshot = browserProfileManager.store.setSitePermission(String(pattern ?? ''), parsedPolicy);
    dataHubBrowser.publishActiveState();
    return snapshot;
  });

  handle('browser:remove-site-permission', (_event, pattern: string) => {
    const snapshot = browserProfileManager.store.removeSitePermission(String(pattern ?? ''));
    dataHubBrowser.publishActiveState();
    return snapshot;
  });

  // --- Browser Data Importer ---
  handle('browser:detect-browsers', () => detectInstalledBrowsers());

  handle('browser:import-from-browser', async (_event, rawRequest: unknown) => {
    const parsed = BrowserImportRequestSchema.parse(rawRequest);
    return importFromDetectedBrowser(parsed);
  });

  handle('browser:import-from-file', async (event, rawKind: unknown, rawTargetProfileId: unknown, domainFilters?: unknown) => {
    // Validate everything the renderer sent before showing a dialog the user might act on.
    if (rawKind !== 'bookmarks-html' && rawKind !== 'cookies-file') {
      throw new Error('Unsupported import file kind.');
    }
    const targetProfileId = requireProfileId(rawTargetProfileId);
    if (!browserProfileManager.store.getProfile(targetProfileId)) {
      throw new Error(`Browser profile not found: ${targetProfileId}`);
    }
    const parent = parentFromEvent(event);
    const filters =
      rawKind === 'bookmarks-html'
        ? [{ name: 'HTML Bookmarks', extensions: ['html', 'htm'] }]
        : [{ name: 'Cookie Files', extensions: ['json', 'txt'] }];

    const dialogOptions = {
      title: rawKind === 'bookmarks-html' ? 'Import Bookmarks HTML' : 'Import Cookies (JSON or cookies.txt)',
      properties: ['openFile'] as Array<'openFile'>,
      filters,
    };
    const picked = parent
      ? await dialog.showOpenDialog(parent, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);
    if (picked.canceled || !picked.filePaths[0]) return null;

    const filePath = picked.filePaths[0];
    // Matches the schema's 20 MB content limit; checked before reading the whole file.
    if ((await stat(filePath)).size > 20_000_000) {
      throw new Error('The selected file is larger than 20 MB.');
    }
    const content = await readFile(filePath, 'utf8');
    const parsed = BrowserImportFileRequestSchema.parse({
      kind: rawKind,
      targetProfileId,
      content,
      sourceLabel: filePath.split(/[/\\]/).pop() || 'Imported file',
      domainFilters,
    });
    return importBrowserDataFile(parsed);
  });

  // --- Chrome Extension Native Messaging Bridge ---
  handle('browser:chrome-bridge-status', () => chromeBridgeServer.getStatus());

  handle('browser:chrome-bridge-refresh-tabs', () => chromeBridgeServer.refreshTabs());

  handle('browser:chrome-bridge-select-tab', (_event, tabId: unknown) => {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId <= 0) {
      throw new Error('A valid Chrome tab id is required.');
    }
    return chromeBridgeServer.request('select_tab', { tabId });
  });

  handle('browser:chrome-bridge-install-host', () => {
    const result = installChromeNativeHost();
    return { result, status: chromeBridgeServer.getStatus() };
  });

  handle('browser:chrome-bridge-uninstall-host', () => {
    const result = uninstallChromeNativeHost();
    return { result, status: chromeBridgeServer.getStatus() };
  });
}
