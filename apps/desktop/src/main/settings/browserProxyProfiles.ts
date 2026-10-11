import { browserProxyChanges, type BrowserProxyList, type StoredBrowserProxies } from '@flexcrew/core/services/settings/browserProxies.js';
import type { AppSettings } from '@flexcrew/core/services/settings/types.js';

// A stable identity lets a first edit retain a legacy proxy's encrypted password.
const legacyId = '2744a116-a84d-4a2e-8b5a-8a61ccbe93d3';

export function savedProxies(settings: AppSettings): StoredBrowserProxies {
  if (settings.browserProxies) return settings.browserProxies;
  const { proxyUrl, proxyUsername, proxyBypass, proxyPasswordId } = settings.preferences;
  if (!proxyUrl) return { activeId: null, profiles: [] };
  return { activeId: legacyId, profiles: [{
    id: legacyId, name: 'Existing proxy', url: proxyUrl, username: proxyUsername,
    bypass: proxyBypass, passwordId: proxyPasswordId,
  }] };
}

export function publicProxies({ activeId, profiles }: StoredBrowserProxies): BrowserProxyList {
  return { activeId, profiles: profiles.map(({ passwordId, ...profile }) => ({
    ...profile, hasPassword: Boolean(passwordId),
  })) };
}

/** Resolve references on the host. The caller rolls back any new secrets if publishing fails. */
export function updateProxies(previous: StoredBrowserProxies, input: unknown, storeSecret: (value: string) => string): StoredBrowserProxies {
  const changes = browserProxyChanges.parse(input);
  const existing = new Map(previous.profiles.map(profile => [profile.id, profile]));
  return {
    activeId: changes.activeId,
    profiles: changes.profiles.map(({ password, removePassword, ...profile }) => {
      const old = existing.get(profile.id);
      // Never forward a saved password to another proxy or username after an address edit.
      const retained = old && !removePassword && old.url === profile.url && old.username === profile.username
        ? old.passwordId : undefined;
      if ((password || retained) && !profile.username) throw new Error('Proxy passwords require a username.');
      if (new URL(profile.url).protocol === 'socks5:' && profile.username)
        throw new Error('SOCKS5 authentication is unsupported.');
      return { ...profile, passwordId: password && !removePassword ? storeSecret(password) : retained };
    }),
  };
}
