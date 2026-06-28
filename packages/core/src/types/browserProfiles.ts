import { z } from 'zod';

/** Which browser engine handles agent browser actions. */
export const BrowserBackendModeSchema = z.enum(['embedded', 'chrome-extension']);
export type BrowserBackendMode = z.infer<typeof BrowserBackendModeSchema>;

/** Per-domain policy controlling whether the agent may automate a site. */
export const SitePermissionPolicySchema = z.enum(['allow', 'ask', 'block']);
export type SitePermissionPolicy = z.infer<typeof SitePermissionPolicySchema>;

export const BrowserVendorSchema = z.enum([
  'chrome',
  'arc',
  'brave',
  'edge',
  'vivaldi',
  'chromium',
  'firefox',
  'safari',
]);
export type BrowserVendor = z.infer<typeof BrowserVendorSchema>;

/**
 * FlexCrew profile ids (`default`, `isolated`, `prof_<hex>`). They become Electron
 * partition names and path segments, so only a conservative charset is accepted.
 */
export const BrowserProfileIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,64}$/, 'Invalid browser profile id.');

/**
 * Profile folder name inside a source browser (Chromium `Default`, `Profile 1`;
 * Firefox `abcd1234.default-release`). Joined onto the browser's data directory,
 * so anything that could escape it (separators, `..`, drive colons, NUL) is refused.
 */
export const SourceBrowserProfileIdSchema = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (id) => id.trim().length > 0 && id !== '.' && !/[/\\:\0]/.test(id) && !id.includes('..'),
    'Invalid source browser profile id.'
  );

export const BrowserProfileSchema = z.object({
  id: BrowserProfileIdSchema,
  name: z.string().min(1).max(80),
  /** True for disk-backed `persist:` Electron partitions; false for ephemeral per-chat sessions. */
  persistent: z.boolean(),
  createdAt: z.number().int().nonnegative(),
  lastUsedAt: z.number().int().nonnegative(),
  importedFrom: z.string().max(120).optional(),
});
export type BrowserProfile = z.infer<typeof BrowserProfileSchema>;

export const BrowserBookmarkSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().max(300),
  url: z.string().url().max(4000),
  folder: z.string().max(200).default(''),
  createdAt: z.number().int().nonnegative(),
  source: z.string().max(120).optional(),
});
export type BrowserBookmark = z.infer<typeof BrowserBookmarkSchema>;

export const BrowserHistoryEntrySchema = z.object({
  url: z.string().url().max(4000),
  title: z.string().max(300),
  visitCount: z.number().int().positive(),
  lastVisitedAt: z.number().int().nonnegative(),
  source: z.string().max(120).optional(),
});
export type BrowserHistoryEntry = z.infer<typeof BrowserHistoryEntrySchema>;

export const BrowserSitePermissionSchema = z.object({
  pattern: z.string().min(1).max(255),
  policy: SitePermissionPolicySchema,
  updatedAt: z.number().int().nonnegative(),
});
export type BrowserSitePermission = z.infer<typeof BrowserSitePermissionSchema>;

export const BrowserCookieRecordSchema = z.object({
  name: z.string().min(1).max(512),
  value: z.string().max(16384),
  domain: z.string().min(1).max(255),
  path: z.string().max(2048).default('/'),
  secure: z.boolean().default(true),
  httpOnly: z.boolean().default(false),
  sameSite: z.enum(['unspecified', 'no_restriction', 'lax', 'strict']).default('lax'),
  expirationDate: z.number().positive().optional(),
});
export type BrowserCookieRecord = z.infer<typeof BrowserCookieRecordSchema>;

export interface BrowserCookieDomainSummary {
  domain: string;
  count: number;
  secureCount: number;
  httpOnlyCount: number;
}

export interface BrowserImportCapabilities {
  bookmarks: boolean;
  history: boolean;
  cookies: boolean;
  /** Human-readable explanation when cookies require OS consent or are blocked (e.g. Windows v20). */
  cookieNote?: string;
}

export interface DetectedBrowserProfile {
  vendor: BrowserVendor;
  vendorLabel: string;
  profileId: string;
  profileName: string;
  profileDir: string;
  capabilities: BrowserImportCapabilities;
}

export const BrowserImportRequestSchema = z.object({
  vendor: BrowserVendorSchema,
  profileId: SourceBrowserProfileIdSchema,
  targetProfileId: BrowserProfileIdSchema,
  includeBookmarks: z.boolean().default(true),
  includeHistory: z.boolean().default(true),
  includeCookies: z.boolean().default(false),
  /** Optional list of domain suffixes to filter cookies/history/bookmarks (e.g. ["github.com"]). */
  domainFilters: z.array(z.string().min(1).max(255)).max(50).optional(),
});
export type BrowserImportRequest = z.infer<typeof BrowserImportRequestSchema>;

export const BrowserImportFileRequestSchema = z.object({
  kind: z.enum(['bookmarks-html', 'cookies-file']),
  targetProfileId: BrowserProfileIdSchema,
  content: z.string().min(1).max(20_000_000),
  sourceLabel: z.string().max(120).optional(),
  domainFilters: z.array(z.string().min(1).max(255)).max(50).optional(),
});
export type BrowserImportFileRequest = z.infer<typeof BrowserImportFileRequestSchema>;

export interface BrowserImportResult {
  bookmarksImported: number;
  historyImported: number;
  cookiesImported: number;
  cookiesSkippedEncrypted: number;
  cookiesFailed: number;
  warnings: string[];
}

export interface BrowserAutocompleteItem {
  kind: 'bookmark' | 'history';
  url: string;
  title: string;
  folder?: string;
  visitCount?: number;
}

export interface BrowserStoreSnapshot {
  /** Default profile for chats that have not picked their own in the browser pane. */
  activeProfileId: string;
  /** Profile whose bookmarks and history count this snapshot contains. */
  scopeProfileId: string;
  backendMode: BrowserBackendMode;
  profiles: BrowserProfile[];
  /** Bookmarks of `scopeProfileId` only. */
  bookmarks: BrowserBookmark[];
  /** Number of history entries saved for `scopeProfileId`. */
  historyCount: number;
  sitePermissions: BrowserSitePermission[];
}

export interface ChromeBridgeTab {
  id: number;
  windowId: number;
  title: string;
  url: string;
  active: boolean;
  groupId?: number;
  inFlexCrewGroup?: boolean;
}

export interface ChromeBridgeConsoleEntry {
  level: 'log' | 'info' | 'warn' | 'error' | 'debug';
  text: string;
  timestamp: number;
  url?: string;
}

export interface ChromeBridgeNetworkEntry {
  url: string;
  method: string;
  status?: number;
  type?: string;
  failed?: boolean;
  errorText?: string;
  timestamp: number;
}

export interface ChromeBridgeStatus {
  running: boolean;
  connected: boolean;
  extensionVersion?: string;
  browserName?: string;
  connectedAt?: number;
  tabs: ChromeBridgeTab[];
  nativeHostInstalled: boolean;
  installedBrowsers: string[];
  /** Folder to load as an unpacked extension; undefined when it cannot be found. */
  extensionDir?: string;
  socketPath: string;
  lastError?: string;
}

/**
 * Chrome Web Store ID of the FlexCrew Browser Bridge extension. A store item keeps
 * one ID for every user and every update, so the native host is registered for it
 * without asking the user to copy it from chrome://extensions.
 */
export const CHROME_BRIDGE_EXTENSION_ID = 'hjbdconmpggikfplejakokjodfehngkb';

/** Chrome Web Store page of the FlexCrew Browser Bridge extension. */
export const CHROME_BRIDGE_STORE_URL = `https://chromewebstore.google.com/detail/${CHROME_BRIDGE_EXTENSION_ID}`;

export interface ChromeNativeHostInstallResult {
  installed: string[];
  skipped: string[];
  manifestPaths: string[];
  hostScriptPath: string;
  extensionDir: string;
  /** Extension IDs allowed to start the host: the Web Store ID plus any developer IDs. */
  extensionIds: string[];
}
