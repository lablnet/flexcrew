import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPersistedFlag } from '../lib/persistedFlag.js';
import type {
  BrowserAutocompleteItem,
  BrowserBackendMode,
  BrowserStoreSnapshot,
  ChromeBridgeStatus,
} from '@flexcrew/core/types/browserProfiles.js';

interface UseBrowserToolbarExtrasOptions {
  sessionName: string;
  currentUrl: string;
  currentTitle: string;
  addressInput: string;
  /** Profile used by this chat's browser; bookmarks and suggestions come from it. */
  profileId?: string;
}

/** Whether the bookmarks bar is shown; shared by every browser pane and remembered. */
const bookmarksBarFlag = createPersistedFlag('flexcrew.browser.bookmarksBar', true);

/**
 * Headless hook powering DataHubBrowserPane's upgraded toolbar:
 * - Address bar autocomplete (bookmarks + history)
 * - Bookmark star toggle & bookmarks strip
 * - Profile selector & Embedded / Connected Chrome backend switcher
 */
export function useBrowserToolbarExtras({
  sessionName,
  currentUrl,
  currentTitle,
  addressInput,
  profileId,
}: UseBrowserToolbarExtrasOptions) {
  const [snapshot, setSnapshot] = useState<BrowserStoreSnapshot | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<ChromeBridgeStatus | null>(null);
  const [suggestions, setSuggestions] = useState<BrowserAutocompleteItem[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const bookmarksBarOpen = useSyncExternalStore(bookmarksBarFlag.subscribe, bookmarksBarFlag.get);
  const setBookmarksBarOpen = bookmarksBarFlag.set;

  /**
   * Incremented by every refresh and by the effect cleanup, so a response that
   * arrives after the profile changed (or after unmount) is dropped instead of
   * overwriting newer data.
   */
  const requestId = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const [snap, bridge] = await Promise.all([
        window.agentApi.getBrowserSnapshot(profileId),
        window.agentApi.getChromeBridgeStatus(),
      ]);
      if (id !== requestId.current || !mounted.current) return;
      setSnapshot(snap);
      setBridgeStatus(bridge);
    } catch {
      // Non-fatal: the toolbar works without bookmarks/profiles (e.g. minimal test environments).
    }
  }, [profileId]);

  useEffect(() => {
    void refresh();
    const unsub = window.agentApi.onChromeBridgeStatus?.((status) => setBridgeStatus(status));
    return () => {
      // Invalidate an in-flight refresh for the previous profile.
      requestId.current += 1;
      unsub?.();
    };
  }, [refresh]);

  /** Take a snapshot returned by a mutation; it supersedes any refresh still in flight. */
  const applySnapshot = useCallback((next: BrowserStoreSnapshot) => {
    requestId.current += 1;
    if (mounted.current) setSnapshot(next);
  }, []);

  /** Profile the snapshot describes; the chat's own once known. */
  const scopeProfileId = profileId ?? snapshot?.scopeProfileId;

  useEffect(() => {
    if (!suggestionsOpen || !scopeProfileId) return;
    let cancelled = false;
    void window.agentApi
      .browserAutocomplete?.(scopeProfileId, addressInput, 8)
      .then((items) => {
        if (!cancelled) setSuggestions(items ?? []);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [addressInput, scopeProfileId, suggestionsOpen]);

  const isBookmarked = useMemo(() => {
    if (!currentUrl || !snapshot) return false;
    return snapshot.bookmarks.some((b) => b.url === currentUrl);
  }, [currentUrl, snapshot]);

  /** Add or remove the current page's bookmark; rejects on IPC failure so the caller can show it. */
  const toggleBookmark = useCallback(async () => {
    if (!currentUrl || !scopeProfileId) return;
    const next = isBookmarked
      ? await window.agentApi.removeBrowserBookmark(scopeProfileId, currentUrl)
      : await window.agentApi.addBrowserBookmark(
          scopeProfileId,
          currentUrl,
          currentTitle || currentUrl
        );
    applySnapshot(next);
  }, [applySnapshot, currentTitle, currentUrl, isBookmarked, scopeProfileId]);

  /** Switch only this chat's browser to another profile; rejects if reopening the page fails. */
  const switchProfile = useCallback(
    async (nextProfileId: string) => {
      const next = await window.agentApi.setBrowserActiveProfile(nextProfileId, sessionName);
      applySnapshot(next);
    },
    [applySnapshot, sessionName]
  );

  /** Switch the browser backend; rejects on IPC failure so the caller can show it. */
  const switchBackendMode = useCallback(
    async (mode: BrowserBackendMode) => {
      await window.agentApi.setBrowserBackendMode(mode);
      // Re-read so the snapshot stays scoped to this chat's profile.
      await refresh();
    },
    [refresh]
  );

  return {
    snapshot,
    bridgeStatus,
    suggestions,
    suggestionsOpen,
    setSuggestionsOpen,
    bookmarksBarOpen,
    setBookmarksBarOpen,
    isBookmarked,
    toggleBookmark,
    switchProfile,
    switchBackendMode,
  };
}
