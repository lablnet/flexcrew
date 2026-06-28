import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BrowserCookieDomainSummary,
  BrowserStoreSnapshot,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserSettingsConfirm, BrowserSettingsFeedback } from './useBrowserSettingsFeedback.js';
import { useGuardedState } from './useGuardedState.js';

/** Cookie domains listed at once; the rest are summarised as "+N more". */
export const COOKIE_DOMAIN_LIMIT = 30;

type PendingProfileAction =
  | { kind: 'delete-profile'; profileId: string; name: string }
  | { kind: 'clear-cookies'; domain?: string }
  | { kind: 'clear-history' };

/** Confirmation text for a destructive profile action. */
function describePending(pending: PendingProfileAction): BrowserSettingsConfirm {
  switch (pending.kind) {
    case 'delete-profile':
      return {
        title: 'Delete browser profile?',
        description: `“${pending.name}” and its cookies, history and bookmarks will be removed. This cannot be undone.`,
        confirmLabel: 'Delete profile',
      };
    case 'clear-cookies':
      return pending.domain
        ? {
            title: 'Clear cookies for this site?',
            description: `All cookies stored for ${pending.domain} will be removed. You may be signed out of it.`,
            confirmLabel: 'Clear cookies',
          }
        : {
            title: 'Clear all cookies?',
            description: 'Every cookie stored in this profile will be removed. You will be signed out of all sites.',
            confirmLabel: 'Clear all cookies',
          };
    case 'clear-history':
      return {
        title: 'Clear browsing history?',
        description: 'This profile’s browsing history will be removed. This cannot be undone.',
        confirmLabel: 'Clear history',
      };
  }
}

interface Options {
  snapshot: BrowserStoreSnapshot | null;
  setSnapshot: (snapshot: BrowserStoreSnapshot) => void;
  feedback: BrowserSettingsFeedback;
}

/**
 * Profiles & cookies card: select/create/delete profiles, list cookie domains of
 * the default profile, and clear cookies or history. Destructive actions wait for
 * an explicit confirmation (`confirm` / `acceptConfirm` / `cancelConfirm`).
 */
export function useBrowserProfilesSettings({ snapshot, setSnapshot, feedback }: Options) {
  const { runAction, setNotice } = feedback;
  const [cookieDomains, setCookieDomains] = useGuardedState<BrowserCookieDomainSummary[]>([]);
  const [newProfileName, setNewProfileName] = useState('');
  const [pending, setPending] = useState<PendingProfileAction | null>(null);
  const cookieRequest = useRef(0);
  const activeProfileId = snapshot?.activeProfileId;

  /** Reload the cookie summary; a newer request (or another profile) supersedes older responses. */
  const refreshCookies = useCallback(
    async (profileId: string) => {
      const id = ++cookieRequest.current;
      try {
        const domains = await window.agentApi.listBrowserCookieDomains(profileId);
        if (id === cookieRequest.current) setCookieDomains(domains);
      } catch {
        if (id === cookieRequest.current) setCookieDomains([]);
      }
    },
    [setCookieDomains]
  );

  useEffect(() => {
    if (activeProfileId) void refreshCookies(activeProfileId);
  }, [activeProfileId, refreshCookies]);

  const selectProfile = useCallback(
    (profileId: string) =>
      runAction('select-profile', async () => {
        setSnapshot(await window.agentApi.setBrowserActiveProfile(profileId));
      }),
    [runAction, setSnapshot]
  );

  const createProfile = useCallback(
    () =>
      runAction('create-profile', async () => {
        const name = newProfileName.trim();
        if (!name) return;
        setSnapshot(await window.agentApi.createBrowserProfile(name));
        setNewProfileName('');
        setNotice(`Created profile "${name}".`);
      }),
    [newProfileName, runAction, setNotice, setSnapshot]
  );

  const requestDeleteProfile = useCallback(
    (profileId: string) => {
      const name = snapshot?.profiles.find((p) => p.id === profileId)?.name ?? profileId;
      setPending({ kind: 'delete-profile', profileId, name });
    },
    [snapshot]
  );
  const requestClearCookies = useCallback((domain?: string) => setPending({ kind: 'clear-cookies', domain }), []);
  const requestClearHistory = useCallback(() => setPending({ kind: 'clear-history' }), []);
  const cancelConfirm = useCallback(() => setPending(null), []);

  /** Run the confirmed destructive action against the profile it was requested for. */
  const acceptConfirm = useCallback(() => {
    const action = pending;
    setPending(null);
    if (!action) return;
    if (action.kind === 'delete-profile') {
      void runAction('delete-profile', async () => {
        setSnapshot(await window.agentApi.deleteBrowserProfile(action.profileId));
      });
      return;
    }
    if (!activeProfileId) return;
    if (action.kind === 'clear-cookies') {
      void runAction('clear-cookies', async () => {
        const removed = await window.agentApi.clearBrowserCookies(activeProfileId, action.domain);
        await refreshCookies(activeProfileId);
        setNotice(
          action.domain
            ? `Cleared ${removed} cookie(s) for ${action.domain}.`
            : `Cleared ${removed} cookie(s) from this profile.`
        );
      });
      return;
    }
    void runAction('clear-history', async () => {
      setSnapshot(await window.agentApi.clearBrowserHistory(activeProfileId));
      setNotice("Cleared this profile's browsing history.");
    });
  }, [activeProfileId, pending, refreshCookies, runAction, setNotice, setSnapshot]);

  const cookieSummary = useMemo(
    () => ({
      visible: cookieDomains.slice(0, COOKIE_DOMAIN_LIMIT),
      hiddenCount: Math.max(0, cookieDomains.length - COOKIE_DOMAIN_LIMIT),
      totalCookies: cookieDomains.reduce((sum, d) => sum + d.count, 0),
      domainCount: cookieDomains.length,
    }),
    [cookieDomains]
  );

  return {
    cookieSummary,
    refreshCookies,
    newProfileName,
    setNewProfileName,
    selectProfile,
    createProfile,
    requestDeleteProfile,
    requestClearCookies,
    requestClearHistory,
    confirm: pending ? describePending(pending) : null,
    acceptConfirm,
    cancelConfirm,
  };
}
