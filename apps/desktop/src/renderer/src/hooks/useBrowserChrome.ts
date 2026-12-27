import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type {
  BrowserControl,
  BrowserDeviceMode,
  DataHubBrowserState,
} from '@flexcrew/core/types/datahubBrowser.js';
import type { BrowserBackendMode } from '@flexcrew/core/types/browserProfiles.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import {
  agentHasControl,
  buildAgentBar,
  buildBrowserMenu,
  buildProfileMenu,
  isBrowserLocked,
  nextOmniboxHighlight,
  siteIndicator,
} from '../lib/browserChrome.js';
import type { useBrowserToolbarExtras } from './useBrowserToolbarExtras.js';
import { useCoverBrowserView } from './useBrowserViewCover.js';

type ToolbarExtras = ReturnType<typeof useBrowserToolbarExtras>;

interface BrowserChromeOptions {
  sessionName: string;
  state: DataHubBrowserState | null;
  busy: boolean;
  builderOpen: boolean;
  extras: ToolbarExtras;
  control: (action: BrowserControl) => void;
  /** Runs a browser action with the pane's busy/error handling; never rejects. */
  perform: (action: () => Promise<unknown>) => Promise<void>;
  setUrl: (url: string) => void;
  setEditingUrl: (editing: boolean) => void;
  setShowPreview: (show: boolean) => void;
  setBuilderOpen: (open: boolean) => void;
  onCatalogChange: () => void;
  openTab: () => void;
}

/** Widths (px) below which the toolbar drops secondary controls. */
const COMPACT_WIDTH = 460;
const NARROW_WIDTH = 340;

const openBrowserSettings = () => dispatchAppCommand({ type: 'open-settings', section: 'network' });

/**
 * UI state and actions for the browser's window chrome: responsive layout, the
 * address bar (with keyboard-navigable suggestions), the "⋮" and profile menus,
 * the agent infobar and shortcuts. Components render what this returns and stay
 * free of logic; the menu/infobar models come from `lib/browserChrome.ts`.
 */
export function useBrowserChrome({
  sessionName,
  state,
  busy,
  builderOpen,
  extras,
  control,
  perform,
  setUrl,
  setEditingUrl,
  setShowPreview,
  setBuilderOpen,
  onCatalogChange,
  openTab,
}: BrowserChromeOptions) {
  const rootRef = useRef<HTMLElement>(null);
  const omniboxRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const [width, setWidth] = useState(800);
  const [omniboxFocused, setOmniboxFocused] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [profileMenuAt, setProfileMenuAt] = useState<{ x: number; y: number } | null>(null);
  const { suggestions, suggestionsOpen, setSuggestionsOpen } = extras;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const agentControls = agentHasControl(state);
  const suggestionsVisible = omniboxFocused && suggestionsOpen && suggestions.length > 0;
  // A new suggestion list (or closing it) clears the keyboard highlight.
  useEffect(() => setHighlight(-1), [suggestions, suggestionsVisible]);
  // Popups are DOM; the page is a native view drawn above it, so hide the page while one is open.
  useCoverBrowserView(`browser-popups:${sessionName}`, !!menuAt || !!profileMenuAt || suggestionsVisible);

  /** Load a URL in the current tab (from the omnibox, a suggestion or a bookmark). */
  const navigate = useCallback(
    (target: string) => {
      const next = target.trim();
      if (!next || agentControls) return;
      setUrl(next);
      setSuggestionsOpen(false);
      setShowPreview(false);
      omniboxRef.current?.blur();
      void perform(() => window.agentApi.dataHubBrowserOpen(sessionName, next));
    },
    [agentControls, perform, sessionName, setShowPreview, setSuggestionsOpen, setUrl]
  );

  const focusOmnibox = useCallback(() => {
    omniboxRef.current?.focus();
    omniboxRef.current?.select();
  }, []);

  /**
   * Address-bar keys: arrows move through suggestions, Enter opens the highlighted
   * one (otherwise the form submits the typed address), Escape restores the page's URL.
   */
  const onOmniboxKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setUrl(state?.url ?? '');
        setSuggestionsOpen(false);
        omniboxRef.current?.blur();
        return;
      }
      if (event.key === 'Enter' && suggestionsVisible && highlight >= 0 && suggestions[highlight]) {
        event.preventDefault();
        navigate(suggestions[highlight].url);
        return;
      }
      if (!suggestionsVisible) return;
      const next = nextOmniboxHighlight(highlight, suggestions.length, event.key);
      if (next === null) return;
      event.preventDefault();
      setHighlight(next);
    },
    [highlight, navigate, setSuggestionsOpen, setUrl, state?.url, suggestions, suggestionsVisible]
  );

  const onOmniboxChange = useCallback(
    (value: string) => {
      setUrl(value);
      setSuggestionsOpen(true);
    },
    [setSuggestionsOpen, setUrl]
  );
  const onOmniboxFocus = useCallback(() => {
    setEditingUrl(true);
    setOmniboxFocused(true);
    setSuggestionsOpen(true);
  }, [setEditingUrl, setSuggestionsOpen]);
  const onOmniboxBlur = useCallback(() => {
    setEditingUrl(false);
    setOmniboxFocused(false);
    setSuggestionsOpen(false);
  }, [setEditingUrl, setSuggestionsOpen]);

  /** Shortcuts while focus is inside the browser chrome: ⌘/Ctrl+L address bar, ⌘/Ctrl+T new tab. */
  const onRootKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'l') {
        event.preventDefault();
        focusOmnibox();
      } else if (key === 't') {
        event.preventDefault();
        openTab();
      }
    },
    [focusOmnibox, openTab]
  );

  const anchorBelow = (event: MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: rect.right - 230, y: rect.bottom + 4 };
  };

  const locked = isBrowserLocked(state, busy);
  const activeBackend = state?.backendMode ?? extras.snapshot?.backendMode ?? 'embedded';

  // Every IPC call goes through `perform`, which surfaces failures in the pane.
  const setDevice = useCallback(
    (next: BrowserDeviceMode) =>
      void perform(async () => {
        await window.agentApi.dataHubBrowserDevice?.(sessionName, next);
      }),
    [perform, sessionName]
  );
  const switchBackend = useCallback(
    (mode: BrowserBackendMode) => void perform(() => extras.switchBackendMode(mode)),
    [extras.switchBackendMode, perform]
  );
  const toggleBookmark = useCallback(() => void perform(extras.toggleBookmark), [extras.toggleBookmark, perform]);
  const saveRecording = useCallback(
    () =>
      void perform(async () => {
        await window.agentApi.saveDataHubRecording(sessionName, state?.title || 'Recorded browser flow');
        onCatalogChange();
      }),
    [onCatalogChange, perform, sessionName, state?.title]
  );
  const toggleBuilder = useCallback(() => {
    setShowPreview(false);
    setBuilderOpen(!builderOpen);
  }, [builderOpen, setBuilderOpen, setShowPreview]);

  const menuItems = useMemo(
    () =>
      buildBrowserMenu({
        state,
        locked,
        builderOpen,
        bookmarksBarOpen: extras.bookmarksBarOpen,
        activeBackend,
        bridgeConnected: !!extras.bridgeStatus?.connected,
        actions: {
          openTab,
          setBookmarksBarOpen: extras.setBookmarksBarOpen,
          setDevice,
          control,
          saveRecording,
          toggleBuilder,
          switchBackend,
          openSettings: openBrowserSettings,
        },
      }),
    [
      activeBackend, builderOpen, control, extras.bookmarksBarOpen, extras.bridgeStatus?.connected,
      extras.setBookmarksBarOpen, locked, openTab, saveRecording, setDevice, state, switchBackend, toggleBuilder,
    ]
  );

  const activeProfileId = state?.profileId ?? extras.snapshot?.scopeProfileId;
  const profiles = extras.snapshot?.profiles;
  const activeProfile = profiles?.find((p) => p.id === activeProfileId);
  const profileMenuItems = useMemo(
    () =>
      buildProfileMenu({
        profiles: profiles ?? [],
        activeProfileId,
        locked,
        switchProfile: (id) => void perform(() => extras.switchProfile(id)),
        openSettings: openBrowserSettings,
      }),
    [activeProfileId, extras.switchProfile, locked, perform, profiles]
  );

  return {
    rootRef,
    omniboxRef,
    compact: width < COMPACT_WIDTH,
    narrow: width < NARROW_WIDTH,
    omniboxFocused,
    onOmniboxChange,
    onOmniboxFocus,
    onOmniboxBlur,
    onOmniboxKeyDown,
    listboxId,
    highlight,
    onRootKeyDown,
    navigate,
    toggleBookmark,
    site: siteIndicator(state),
    agentControls,
    agentBar: buildAgentBar(state, control),
    activeProfile,
    menu: menuAt,
    openMenu: (event: MouseEvent<HTMLElement>) => setMenuAt(anchorBelow(event)),
    closeMenu: () => setMenuAt(null),
    menuItems,
    profileMenu: profileMenuAt,
    openProfileMenu: (event: MouseEvent<HTMLElement>) => setProfileMenuAt(anchorBelow(event)),
    closeProfileMenu: () => setProfileMenuAt(null),
    profileMenuItems,
    suggestionsVisible,
  };
}
