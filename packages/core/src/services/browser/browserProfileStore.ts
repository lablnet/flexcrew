import { randomBytes } from 'node:crypto';
import { privacyConfiguration } from '../privacy/runtime.js';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import {
  BrowserBackendModeSchema,
  BrowserBookmarkSchema,
  BrowserHistoryEntrySchema,
  BrowserProfileIdSchema,
  BrowserProfileSchema,
  BrowserSitePermissionSchema,
  SitePermissionPolicySchema,
  type BrowserAutocompleteItem,
  type BrowserBackendMode,
  type BrowserBookmark,
  type BrowserHistoryEntry,
  type BrowserProfile,
  type BrowserSitePermission,
  type BrowserStoreSnapshot,
  type SitePermissionPolicy,
} from '../../types/browserProfiles.js';
import { bookmarkIdForUrl, normalizeHttpUrl } from './browserImportParsers.js';
import { evaluateSitePermission, normalizeSitePattern } from './sitePermissions.js';

export const DEFAULT_BROWSER_PROFILE_ID = 'default';
export const ISOLATED_BROWSER_PROFILE_ID = 'isolated';

const MAX_PROFILES = 50;
/** Per-profile caps, so one busy profile cannot evict another profile's entries. */
const MAX_BOOKMARKS = 5000;
const MAX_HISTORY = 5000;
const MAX_SITE_PERMISSIONS = 500;

/**
 * Bookmarks and history belong to one profile. Rows saved before profiles were
 * scoped have no `profileId` and are assigned to the Default profile on load.
 */
const ProfileScoped = { profileId: BrowserProfileIdSchema.default(DEFAULT_BROWSER_PROFILE_ID) };
const StoredBookmarkSchema = BrowserBookmarkSchema.extend(ProfileScoped);
const StoredHistoryEntrySchema = BrowserHistoryEntrySchema.extend(ProfileScoped);
type StoredBookmark = z.infer<typeof StoredBookmarkSchema>;
type StoredHistoryEntry = z.infer<typeof StoredHistoryEntrySchema>;

interface PersistedBrowserStore {
  version: 1;
  activeProfileId: string;
  backendMode: BrowserBackendMode;
  profiles: BrowserProfile[];
  bookmarks: StoredBookmark[];
  history: StoredHistoryEntry[];
  sitePermissions: BrowserSitePermission[];
}

/** Drop the internal `profileId` tag before handing an entry to callers. */
function toBookmark({ profileId: _profileId, ...bookmark }: StoredBookmark): BrowserBookmark {
  return bookmark;
}

/** Parse one field, falling back when it is missing or invalid. */
function parseField<T>(schema: z.ZodType<T, unknown>, value: unknown, fallback: T): T {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/** Keep the valid items of a persisted array; one bad entry must not discard its siblings. */
function parseItems<T>(schema: z.ZodType<T, unknown>, value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  const items: T[] = [];
  for (const item of value) {
    const parsed = schema.safeParse(item);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

/**
 * Rebuild a store from parsed JSON field by field and item by item, so a single
 * invalid entry (e.g. one malformed bookmark) cannot wipe site permissions or profiles.
 */
function parsePersistedStore(raw: Record<string, unknown>): PersistedBrowserStore {
  const seenProfileIds = new Set<string>();
  const profiles = parseItems(BrowserProfileSchema, raw.profiles).filter((p) => {
    if (seenProfileIds.has(p.id)) return false;
    seenProfileIds.add(p.id);
    return true;
  });
  return {
    version: 1,
    activeProfileId: parseField(BrowserProfileIdSchema, raw.activeProfileId, DEFAULT_BROWSER_PROFILE_ID),
    backendMode: parseField(BrowserBackendModeSchema, raw.backendMode, 'embedded'),
    profiles,
    bookmarks: parseItems(StoredBookmarkSchema, raw.bookmarks),
    history: parseItems(StoredHistoryEntrySchema, raw.history),
    sitePermissions: parseItems(BrowserSitePermissionSchema, raw.sitePermissions),
  };
}

/** A non-negative integer timestamp, or `fallback` for NaN, negative, or non-numeric input. */
function sanitizeTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : fallback;
}

/** A positive integer visit count, defaulting to 1 for NaN, zero, negative, or non-numeric input. */
function sanitizeVisitCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.trunc(value) : 1;
}

function createBuiltInProfiles(now: number): BrowserProfile[] {
  return [
    {
      id: DEFAULT_BROWSER_PROFILE_ID,
      name: 'Default (Persistent)',
      persistent: true,
      createdAt: now,
      lastUsedAt: now,
    },
    {
      id: ISOLATED_BROWSER_PROFILE_ID,
      name: 'Isolated (Per-Chat)',
      persistent: false,
      createdAt: now,
      lastUsedAt: now,
    },
  ];
}

function createEmptyStore(now: number = Date.now()): PersistedBrowserStore {
  return {
    version: 1,
    activeProfileId: DEFAULT_BROWSER_PROFILE_ID,
    backendMode: 'embedded',
    profiles: createBuiltInProfiles(now),
    bookmarks: [],
    history: [],
    sitePermissions: [],
  };
}

/**
 * Persistent store for FlexCrew browser profiles, bookmarks, browsing history,
 * per-site agent permissions, and backend selection (`embedded` vs `chrome-extension`).
 *
 * Uses atomic temp-file writes and enforces bounded collection sizes.
 */
export class BrowserProfileStore {
  private readonly storePath: string;
  private cache: PersistedBrowserStore | null = null;

  constructor(storePath?: string) {
    this.storePath = storePath ?? path.join(getFlexCrewHome(), 'browser', 'store.json');
  }

  private load(): PersistedBrowserStore {
    if (this.cache) return this.cache;
    const now = Date.now();
    const data = this.readFromDisk(now);
    this.ensureBuiltInProfiles(data, now);
    if (!data.profiles.some((p) => p.id === data.activeProfileId)) {
      data.activeProfileId = DEFAULT_BROWSER_PROFILE_ID;
    }
    this.cache = data;
    return data;
  }

  private readFromDisk(now: number): PersistedBrowserStore {
    if (!existsSync(this.storePath)) return createEmptyStore(now);
    let text: string;
    try {
      text = readFileSync(this.storePath, 'utf8');
    } catch {
      // Unreadable (e.g. permissions): run with an empty store but leave the file untouched.
      return createEmptyStore(now);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = undefined;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      this.quarantineCorruptFile(now);
      return createEmptyStore(now);
    }
    return parsePersistedStore(raw as Record<string, unknown>);
  }

  /**
   * Move an unparseable store aside before starting empty, so the next save does
   * not silently overwrite data the user might still recover by hand.
   */
  private quarantineCorruptFile(now: number): void {
    try {
      renameSync(this.storePath, `${this.storePath}.corrupt-${now}`);
    } catch {
      // Best effort: the store still works in memory; the file is overwritten on next save.
    }
  }

  /** Ensure both built-in profiles exist and lead the list as `default`, `isolated`. */
  private ensureBuiltInProfiles(data: PersistedBrowserStore, now: number): void {
    const [defaultBuiltIn, isolatedBuiltIn] = createBuiltInProfiles(now);
    const find = (id: string) => data.profiles.find((p) => p.id === id);
    const builtIns = [find(DEFAULT_BROWSER_PROFILE_ID) ?? defaultBuiltIn, find(ISOLATED_BROWSER_PROFILE_ID) ?? isolatedBuiltIn];
    const custom = data.profiles.filter(
      (p) => p.id !== DEFAULT_BROWSER_PROFILE_ID && p.id !== ISOLATED_BROWSER_PROFILE_ID
    );
    data.profiles = [...builtIns, ...custom];
  }

  /**
   * Deep copy of the current state for a mutation. Methods edit the draft and
   * {@link commit} it, so a failed write never leaves the cache ahead of disk.
   */
  private draft(): PersistedBrowserStore {
    return structuredClone(this.load());
  }

  /** Atomically persist `data` (temp file + rename) and only then adopt it as the cache. */
  private commit(data: PersistedBrowserStore): void {
    const dir = path.dirname(this.storePath);
    const tmp = `${this.storePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
      renameSync(tmp, this.storePath);
    } catch (error) {
      try {
        rmSync(tmp, { force: true });
      } catch {
        // Best effort cleanup; the original error is what matters.
      }
      throw error;
    }
    this.cache = data;
  }

  /** Reload from disk (useful after external modification or in tests). */
  reload(): void {
    this.cache = null;
  }

  /**
   * Return a UI-safe snapshot of browser configuration. Bookmarks and the history
   * count are those of `profileId` (default: the active profile); unknown ids fall
   * back to the active profile.
   */
  getSnapshot(profileId?: string): BrowserStoreSnapshot {
    const data = this.load();
    const scopeProfileId =
      profileId && data.profiles.some((p) => p.id === profileId) ? profileId : data.activeProfileId;
    return {
      activeProfileId: data.activeProfileId,
      scopeProfileId,
      backendMode: this.getBackendMode(),
      profiles: data.profiles.map((p) => ({ ...p })),
      bookmarks: data.bookmarks.filter((b) => b.profileId === scopeProfileId).map(toBookmark),
      historyCount: data.history.filter((h) => h.profileId === scopeProfileId).length,
      sitePermissions: data.sitePermissions.map((r) => ({ ...r })),
    };
  }

  /** Throw unless `profileId` exists for writing bookmarks/history. */
  private requireProfile(data: PersistedBrowserStore, profileId: string): void {
    if (!data.profiles.some((p) => p.id === profileId)) {
      throw new Error(`Browser profile not found: ${profileId}`);
    }
  }

  getActiveProfile(): BrowserProfile {
    const data = this.load();
    const profile =
      data.profiles.find((p) => p.id === data.activeProfileId) ??
      data.profiles[0] ??
      createBuiltInProfiles(Date.now())[0];
    return { ...profile };
  }

  getProfile(id: string): BrowserProfile | undefined {
    const profile = this.load().profiles.find((p) => p.id === id);
    return profile ? { ...profile } : undefined;
  }

  getBackendMode(): BrowserBackendMode {
    if (privacyConfiguration().privateMode) return 'embedded';
    return this.load().backendMode;
  }

  setBackendMode(mode: BrowserBackendMode): BrowserStoreSnapshot {
    const validated = BrowserBackendModeSchema.parse(mode);
    if (privacyConfiguration().privateMode && validated !== 'embedded') throw new Error('Private mode supports only the built-in browser.');
    const data = this.draft();
    data.backendMode = validated;
    this.commit(data);
    return this.getSnapshot();
  }

  setActiveProfile(profileId: string): BrowserStoreSnapshot {
    const data = this.draft();
    const target = data.profiles.find((p) => p.id === profileId);
    if (!target) throw new Error(`Browser profile not found: ${profileId}`);
    target.lastUsedAt = Date.now();
    data.activeProfileId = target.id;
    this.commit(data);
    return this.getSnapshot();
  }

  createProfile(name: string, importedFrom?: string): BrowserProfile {
    const trimmed = name.trim().slice(0, 80);
    if (!trimmed) throw new Error('Profile name cannot be empty.');
    const data = this.draft();
    if (data.profiles.length >= MAX_PROFILES) {
      throw new Error(`Maximum of ${MAX_PROFILES} browser profiles reached.`);
    }
    const now = Date.now();
    const profile: BrowserProfile = {
      id: `prof_${randomBytes(6).toString('hex')}`,
      name: trimmed,
      persistent: true,
      createdAt: now,
      lastUsedAt: now,
      importedFrom: importedFrom?.slice(0, 120),
    };
    data.profiles.push(profile);
    this.commit(data);
    return { ...profile };
  }

  /** Throw unless `profileId` names a profile the user may delete. */
  assertDeletable(profileId: string): void {
    if (profileId === DEFAULT_BROWSER_PROFILE_ID || profileId === ISOLATED_BROWSER_PROFILE_ID) {
      throw new Error('Built-in browser profiles cannot be deleted.');
    }
    if (!this.getProfile(profileId)) throw new Error(`Browser profile not found: ${profileId}`);
  }

  /** Delete a profile together with its bookmarks and history. */
  deleteProfile(profileId: string): BrowserStoreSnapshot {
    this.assertDeletable(profileId);
    const data = this.draft();
    data.profiles = data.profiles.filter((p) => p.id !== profileId);
    data.bookmarks = data.bookmarks.filter((b) => b.profileId !== profileId);
    data.history = data.history.filter((h) => h.profileId !== profileId);
    if (data.activeProfileId === profileId) {
      data.activeProfileId = DEFAULT_BROWSER_PROFILE_ID;
    }
    this.commit(data);
    return this.getSnapshot();
  }

  /** Add or update a bookmark by URL in one profile. */
  addBookmark(profileId: string, url: string, title?: string, folder = ''): BrowserBookmark {
    const normalized = normalizeHttpUrl(url);
    if (!normalized) throw new Error('Only http:// and https:// URLs can be bookmarked.');
    const data = this.draft();
    this.requireProfile(data, profileId);
    const existingIdx = data.bookmarks.findIndex(
      (b) => b.profileId === profileId && b.url === normalized
    );
    const entry: StoredBookmark = {
      id: bookmarkIdForUrl(normalized),
      profileId,
      url: normalized,
      title: (title?.trim() || normalized).slice(0, 300),
      folder: folder.trim().slice(0, 200),
      createdAt: existingIdx >= 0 ? data.bookmarks[existingIdx].createdAt : Date.now(),
    };
    if (existingIdx >= 0) {
      data.bookmarks[existingIdx] = entry;
    } else {
      if (data.bookmarks.filter((b) => b.profileId === profileId).length >= MAX_BOOKMARKS) {
        throw new Error(`Maximum of ${MAX_BOOKMARKS} bookmarks per profile reached.`);
      }
      data.bookmarks.unshift(entry);
    }
    this.commit(data);
    return toBookmark(entry);
  }

  /** Remove a bookmark (by id or URL, matched in its normalized form) from one profile. */
  removeBookmark(profileId: string, idOrUrl: string): BrowserStoreSnapshot {
    const data = this.draft();
    const url = normalizeHttpUrl(idOrUrl);
    const matches = (b: StoredBookmark) => b.id === idOrUrl || b.url === idOrUrl || (url !== null && b.url === url);
    data.bookmarks = data.bookmarks.filter((b) => b.profileId !== profileId || !matches(b));
    this.commit(data);
    return this.getSnapshot(profileId);
  }

  /** Merge imported bookmarks into one profile idempotently by URL; returns the number added. */
  mergeBookmarks(profileId: string, incoming: readonly BrowserBookmark[]): number {
    if (incoming.length === 0) return 0;
    const data = this.draft();
    this.requireProfile(data, profileId);
    const own = data.bookmarks.filter((b) => b.profileId === profileId);
    const existingUrls = new Set(own.map((b) => b.url));
    let count = own.length;
    let added = 0;
    const now = Date.now();

    for (const item of incoming) {
      if (count >= MAX_BOOKMARKS) break;
      const normalized = normalizeHttpUrl(item.url);
      if (!normalized || existingUrls.has(normalized)) continue;
      existingUrls.add(normalized);
      data.bookmarks.push({
        id: bookmarkIdForUrl(normalized),
        profileId,
        url: normalized,
        title: (item.title || normalized).slice(0, 300),
        folder: (item.folder || '').slice(0, 200),
        createdAt: sanitizeTimestamp(item.createdAt, now),
        source: item.source?.slice(0, 120),
      });
      count++;
      added++;
    }

    if (added > 0) this.commit(data);
    return added;
  }

  /**
   * Replace one profile's history with `entries`, newest first and capped at
   * MAX_HISTORY. Other profiles' history is untouched.
   */
  private setProfileHistory(
    data: PersistedBrowserStore,
    profileId: string,
    entries: StoredHistoryEntry[]
  ): void {
    const sorted = [...entries].sort((a, b) => b.lastVisitedAt - a.lastVisitedAt);
    if (sorted.length > MAX_HISTORY) sorted.length = MAX_HISTORY;
    data.history = [...data.history.filter((h) => h.profileId !== profileId), ...sorted];
  }

  /** Record a page visit in one profile's history (only call for persistent profiles). */
  recordHistoryVisit(profileId: string, url: string, title?: string, source?: string): void {
    const normalized = normalizeHttpUrl(url);
    if (!normalized) return;
    const data = this.draft();
    if (!data.profiles.some((p) => p.id === profileId)) return;
    const now = Date.now();
    const existing = data.history.find((h) => h.profileId === profileId && h.url === normalized);
    if (existing) {
      existing.visitCount += 1;
      existing.lastVisitedAt = now;
      if (title?.trim()) existing.title = title.trim().slice(0, 300);
    } else {
      data.history.unshift({
        profileId,
        url: normalized,
        title: (title?.trim() || normalized).slice(0, 300),
        visitCount: 1,
        lastVisitedAt: now,
        source: source?.slice(0, 120),
      });
      const own = data.history.filter((h) => h.profileId === profileId);
      if (own.length > MAX_HISTORY) this.setProfileHistory(data, profileId, own);
    }
    this.commit(data);
  }

  /** Merge imported history into one profile, keeping max visitCount and latest timestamp per URL. */
  mergeHistory(profileId: string, incoming: readonly BrowserHistoryEntry[]): number {
    if (incoming.length === 0) return 0;
    const data = this.draft();
    this.requireProfile(data, profileId);
    const byUrl = new Map(
      data.history.filter((h) => h.profileId === profileId).map((h) => [h.url, h])
    );
    let imported = 0;
    const now = Date.now();

    for (const item of incoming) {
      const normalized = normalizeHttpUrl(item.url);
      if (!normalized) continue;
      const existing = byUrl.get(normalized);
      if (existing) {
        existing.visitCount = Math.max(existing.visitCount, sanitizeVisitCount(item.visitCount));
        existing.lastVisitedAt = Math.max(existing.lastVisitedAt, sanitizeTimestamp(item.lastVisitedAt, 0));
        if (!existing.title && item.title) existing.title = item.title.slice(0, 300);
      } else {
        byUrl.set(normalized, {
          profileId,
          url: normalized,
          title: (item.title || normalized).slice(0, 300),
          visitCount: sanitizeVisitCount(item.visitCount),
          lastVisitedAt: sanitizeTimestamp(item.lastVisitedAt, now),
          source: item.source?.slice(0, 120),
        });
        imported++;
      }
    }

    this.setProfileHistory(data, profileId, [...byUrl.values()]);
    this.commit(data);
    return imported;
  }

  /** Clear one profile's browsing history. */
  clearHistory(profileId: string): BrowserStoreSnapshot {
    const data = this.draft();
    data.history = data.history.filter((h) => h.profileId !== profileId);
    this.commit(data);
    return this.getSnapshot(profileId);
  }

  /** Return ranked bookmark & history autocomplete suggestions from one profile. */
  autocomplete(profileId: string, query: string, limit = 8): BrowserAutocompleteItem[] {
    const data = this.load();
    const q = query.trim().toLowerCase();
    const maxItems = Math.max(1, Math.min(25, limit));

    const scored: Array<{ score: number; item: BrowserAutocompleteItem }> = [];
    const seenUrls = new Set<string>();

    for (const b of data.bookmarks) {
      if (b.profileId !== profileId) continue;
      const titleLower = b.title.toLowerCase();
      const urlLower = b.url.toLowerCase();
      if (q && !titleLower.includes(q) && !urlLower.includes(q)) continue;
      seenUrls.add(b.url);
      const exactBonus = q && (titleLower.startsWith(q) || urlLower.includes(`://${q}`)) ? 100 : 0;
      scored.push({
        score: 200 + exactBonus,
        item: { kind: 'bookmark', url: b.url, title: b.title, folder: b.folder },
      });
    }

    for (const h of data.history) {
      if (h.profileId !== profileId || seenUrls.has(h.url)) continue;
      const titleLower = h.title.toLowerCase();
      const urlLower = h.url.toLowerCase();
      if (q && !titleLower.includes(q) && !urlLower.includes(q)) continue;
      seenUrls.add(h.url);
      const exactBonus = q && (titleLower.startsWith(q) || urlLower.includes(`://${q}`)) ? 80 : 0;
      const visitBonus = Math.min(50, h.visitCount * 3);
      scored.push({
        score: 100 + exactBonus + visitBonus,
        item: { kind: 'history', url: h.url, title: h.title, visitCount: h.visitCount },
      });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, maxItems).map((s) => s.item);
  }

  /** Set or update a per-site agent permission rule (`allow` | `ask` | `block`). */
  setSitePermission(pattern: string, policy: SitePermissionPolicy): BrowserStoreSnapshot {
    const validatedPolicy = SitePermissionPolicySchema.parse(policy);
    const normalized = normalizeSitePattern(pattern);
    if (!normalized) throw new Error(`Invalid site pattern: ${pattern}`);
    const data = this.draft();
    const existing = data.sitePermissions.find((r) => r.pattern === normalized);
    if (existing) {
      existing.policy = validatedPolicy;
      existing.updatedAt = Date.now();
    } else {
      if (data.sitePermissions.length >= MAX_SITE_PERMISSIONS) {
        throw new Error(`Maximum of ${MAX_SITE_PERMISSIONS} site permission rules reached.`);
      }
      data.sitePermissions.push({
        pattern: normalized,
        policy: validatedPolicy,
        updatedAt: Date.now(),
      });
    }
    data.sitePermissions.sort((a, b) => a.pattern.localeCompare(b.pattern));
    this.commit(data);
    return this.getSnapshot();
  }

  removeSitePermission(pattern: string): BrowserStoreSnapshot {
    const normalized = normalizeSitePattern(pattern) ?? pattern.trim().toLowerCase();
    const data = this.draft();
    data.sitePermissions = data.sitePermissions.filter((r) => r.pattern !== normalized);
    this.commit(data);
    return this.getSnapshot();
  }

  evaluatePermission(url: string): { policy: SitePermissionPolicy; matchedPattern?: string } {
    return evaluateSitePermission(url, this.load().sitePermissions);
  }
}
