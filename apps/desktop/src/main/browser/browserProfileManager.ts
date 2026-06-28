import { createHash } from 'node:crypto';
import { session, type CookiesSetDetails } from 'electron';
import {
  BrowserProfileStore,
  DEFAULT_BROWSER_PROFILE_ID,
  ISOLATED_BROWSER_PROFILE_ID,
} from '@flexcrew/core/services/browser/browserProfileStore.js';
import type {
  BrowserCookieDomainSummary,
  BrowserCookieRecord,
  BrowserProfile,
} from '@flexcrew/core/types/browserProfiles.js';

/**
 * Coordinates persistent Electron browser partitions, cookie inspection/injection,
 * and browsing history persistence on top of `BrowserProfileStore`.
 */
export class BrowserProfileManager {
  readonly store: BrowserProfileStore;

  constructor(store = new BrowserProfileStore()) {
    this.store = store;
  }

  /**
   * Resolve the Electron `partition` string for a given chat session.
   * Persistent profiles use `persist:flexcrew-browser-<id>`; the isolated profile uses
   * an ephemeral per-chat partition (`datahub-<hash>`).
   */
  partitionForSession(sessionName: string, overrideProfileId?: string): {
    partition: string;
    profile: BrowserProfile;
  } {
    const profile =
      (overrideProfileId ? this.store.getProfile(overrideProfileId) : undefined) ??
      this.store.getActiveProfile();

    if (!profile.persistent || profile.id === ISOLATED_BROWSER_PROFILE_ID) {
      return {
        partition: `datahub-${createHash('sha256').update(sessionName).digest('hex').slice(0, 24)}`,
        profile,
      };
    }

    return {
      partition: this.partitionForProfile(profile.id),
      profile,
    };
  }

  /** Stable Electron `persist:` partition name for a persistent profile ID. */
  partitionForProfile(profileId: string): string {
    const safeId = profileId.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_BROWSER_PROFILE_ID;
    return `persist:flexcrew-browser-${safeId}`;
  }

  /** Summarize stored cookies grouped by domain for a persistent profile. */
  async listCookieDomains(profileId: string): Promise<BrowserCookieDomainSummary[]> {
    const profile = this.store.getProfile(profileId);
    if (!profile || !profile.persistent) return [];

    const ses = session.fromPartition(this.partitionForProfile(profile.id));
    const cookies = await ses.cookies.get({});
    const byDomain = new Map<string, BrowserCookieDomainSummary>();

    for (const c of cookies) {
      const domain = (c.domain || '').replace(/^\.+/, '') || '(local)';
      const existing = byDomain.get(domain);
      if (existing) {
        existing.count += 1;
        if (c.secure) existing.secureCount += 1;
        if (c.httpOnly) existing.httpOnlyCount += 1;
      } else {
        byDomain.set(domain, {
          domain,
          count: 1,
          secureCount: c.secure ? 1 : 0,
          httpOnlyCount: c.httpOnly ? 1 : 0,
        });
      }
    }

    return [...byDomain.values()].sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
  }

  /** Clear cookies for one domain (or the entire profile if `domain` is omitted). */
  async clearCookies(profileId: string, domain?: string): Promise<number> {
    const profile = this.store.getProfile(profileId);
    if (!profile || !profile.persistent) return 0;

    const ses = session.fromPartition(this.partitionForProfile(profile.id));
    if (!domain) {
      const all = await ses.cookies.get({});
      await ses.clearStorageData({ storages: ['cookies'] });
      return all.length;
    }

    const target = domain.trim().toLowerCase().replace(/^\.+/, '');
    const all = await ses.cookies.get({});
    let removed = 0;
    for (const c of all) {
      const cDomain = (c.domain || '').toLowerCase().replace(/^\.+/, '');
      if (cDomain !== target && !cDomain.endsWith(`.${target}`)) continue;
      const url = `${c.secure ? 'https' : 'http'}://${cDomain}${c.path || '/'}`;
      try {
        await ses.cookies.remove(url, c.name);
        removed++;
      } catch {
        // Skip cookies Electron cannot remove individually
      }
    }
    return removed;
  }

  /** Inject imported cookies into a persistent profile's Electron session. */
  async importCookies(
    profileId: string,
    cookies: readonly BrowserCookieRecord[]
  ): Promise<{ imported: number; failed: number }> {
    const profile = this.store.getProfile(profileId);
    if (!profile || !profile.persistent) {
      throw new Error('Cookies can only be imported into a persistent browser profile.');
    }

    const ses = session.fromPartition(this.partitionForProfile(profile.id));
    let imported = 0;
    let failed = 0;

    for (const c of cookies) {
      const cleanHost = c.domain.replace(/^\.+/, '');
      if (!cleanHost) {
        failed++;
        continue;
      }
      const details: CookiesSetDetails = {
        url: `${c.secure ? 'https' : 'http'}://${cleanHost}${c.path || '/'}`,
        name: c.name,
        value: c.value,
        domain: c.domain.startsWith('.') ? c.domain : undefined,
        path: c.path || '/',
        secure: c.secure,
        httpOnly: c.httpOnly,
        sameSite: c.sameSite,
        expirationDate: c.expirationDate,
      };
      try {
        await ses.cookies.set(details);
        imported++;
      } catch {
        failed++;
      }
    }

    return { imported, failed };
  }

  /**
   * Delete a profile and wipe its saved browser data (cookies, local storage,
   * cache, etc.) so logins do not outlive it on disk. Callers must close any
   * browser views still using the profile first.
   */
  async deleteProfile(profileId: string): Promise<void> {
    const profile = this.store.getProfile(profileId);
    // Validate (built-ins, unknown ids) before touching any data.
    if (!profile) throw new Error(`Browser profile not found: ${profileId}`);
    this.store.assertDeletable(profileId);
    if (profile.persistent) {
      const ses = session.fromPartition(this.partitionForProfile(profile.id));
      await ses.clearStorageData();
      await ses.clearCache();
    }
    this.store.deleteProfile(profileId);
  }

  /** Record a visited URL in history when using a persistent profile. */
  recordVisitIfPersistent(profileId: string | undefined, url: string, title?: string): void {
    const profile = profileId ? this.store.getProfile(profileId) : this.store.getActiveProfile();
    if (!profile?.persistent) return;
    this.store.recordHistoryVisit(profile.id, url, title, 'FlexCrew');
  }
}

export const browserProfileManager = new BrowserProfileManager();
