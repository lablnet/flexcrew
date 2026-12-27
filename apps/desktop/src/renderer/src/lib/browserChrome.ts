import {
  Bookmark,
  Chrome,
  Circle,
  ExternalLink,
  Minimize2,
  Monitor,
  MousePointer2,
  Plus,
  Save,
  Settings,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import type {
  BrowserControl,
  BrowserDeviceMode,
  DataHubBrowserState,
} from '@flexcrew/core/types/datahubBrowser.js';
import type { BrowserBackendMode, BrowserProfile } from '@flexcrew/core/types/browserProfiles.js';
import { type ContextMenuItem } from '@flexcrew/ui';

/**
 * Pure view-model builders for the browser pane's chrome (toolbar menus, the
 * agent infobar, the address-bar site icon and suggestion keyboard handling).
 * The hooks own state and side effects; everything here is deterministic.
 */

/** How the address bar describes the current page. */
export type SiteIndicator = 'none' | 'secure' | 'insecure' | 'ask' | 'blocked';

/** Infobar under the toolbar describing who controls the page. */
export interface AgentBarModel {
  tone: 'idle' | 'agent' | 'manual' | 'waiting' | 'recording';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** The agent is working on the page, so the page and its controls wait for Take control. */
export function agentHasControl(state: DataHubBrowserState | null): boolean {
  return state?.controller === 'agent' && !state.handoff;
}

/**
 * True while the user must not change tabs, profiles or start new work: a local action is in
 * flight, the agent has control, a human handoff is pending, or a run is active/waiting.
 */
export function isBrowserLocked(state: DataHubBrowserState | null, busy: boolean): boolean {
  const status = state?.execution?.status;
  return busy || agentHasControl(state) || !!state?.handoff || status === 'running' || status === 'waiting';
}

/** Describe the page's address for the omnibox icon (site rule first, then the scheme). */
export function siteIndicator(state: DataHubBrowserState | null): SiteIndicator {
  if (!state?.url) return 'none';
  if (state.sitePermission === 'block') return 'blocked';
  if (state.sitePermission === 'ask') return 'ask';
  return state.url.startsWith('https://') ? 'secure' : 'insecure';
}

/**
 * Build the infobar text and its one action from the browser's control state. There is a bar whenever
 * a page is open, also when nobody is working: a bar that comes and goes would resize the page, and
 * the agent's screenshot coordinates would no longer match it.
 */
export function buildAgentBar(
  state: DataHubBrowserState | null,
  control: (action: BrowserControl) => void
): AgentBarModel | null {
  // The agent's tab is in the user's own Chrome, so this shows also while no page is open here.
  const chromeBar = state && buildChromeBar(state, control);
  if (!state?.open) return chromeBar;
  if (state.handoff) {
    return {
      tone: 'waiting',
      message: 'Waiting for you to finish in the page. The run timer is paused.',
      actionLabel: 'Continue',
      onAction: () => control('resume'),
    };
  }
  if (agentHasControl(state)) {
    return {
      tone: 'agent',
      message: 'The agent is using this page.',
      actionLabel: 'Take control',
      onAction: () => control('take-control'),
    };
  }
  if (state.controller === 'user') {
    return {
      tone: 'manual',
      message: 'You have control. The agent is waiting.',
      actionLabel: 'Give back control',
      onAction: () => control('resume'),
    };
  }
  if (chromeBar) return chromeBar;
  if (state.recording) {
    return {
      tone: 'recording',
      message: 'Recording your clicks and typing (passwords are skipped).',
      actionLabel: 'Stop recording',
      onAction: () => control('stop-recording'),
    };
  }
  if (state.paused) {
    const message =
      state.pauseReason === 'hidden'
        ? 'Agent paused while the browser was hidden.'
        : state.pauseReason === 'interrupted'
          ? 'Agent was interrupted.'
          : 'You have control. The agent is paused.';
    return { tone: 'manual', message, actionLabel: 'Let agent continue', onAction: () => control('resume') };
  }
  return { tone: 'idle', message: 'You are browsing. The agent is not using this page.' };
}

/** The same bar for the agent's tab in the user's own Chrome; null while the agent is not using it. */
function buildChromeBar(state: DataHubBrowserState, control: (action: BrowserControl) => void): AgentBarModel | null {
  if (state.chromeController === 'agent')
    return {
      tone: 'agent',
      message: 'The agent is using a tab in your Chrome.',
      actionLabel: 'Take control',
      onAction: () => control('take-control'),
    };
  if (state.chromeController === 'user')
    return {
      tone: 'manual',
      message: 'You have control of the Chrome tab. The agent is waiting.',
      actionLabel: 'Give back control',
      onAction: () => control('resume'),
    };
  return null;
}

/** Everything the "⋮" browser menu shows and the callbacks its entries trigger. */
export interface BrowserMenuInput {
  state: DataHubBrowserState | null;
  locked: boolean;
  builderOpen: boolean;
  bookmarksBarOpen: boolean;
  activeBackend: BrowserBackendMode;
  bridgeConnected: boolean;
  actions: {
    openTab: () => void;
    setBookmarksBarOpen: (open: boolean) => void;
    setDevice: (device: BrowserDeviceMode) => void;
    control: (action: BrowserControl) => void;
    saveRecording: () => void;
    toggleBuilder: () => void;
    switchBackend: (mode: BrowserBackendMode) => void;
    openSettings: () => void;
  };
}

/** Build the "⋮" browser menu entries. */
export function buildBrowserMenu({
  state,
  locked,
  builderOpen,
  bookmarksBarOpen,
  activeBackend,
  bridgeConnected,
  actions,
}: BrowserMenuInput): ContextMenuItem[] {
  const open = !!state?.open;
  const device = state?.device ?? 'desktop';
  return [
    { id: 'new-tab', label: 'New tab', icon: Plus, hint: '⌘T', disabled: locked, onSelect: actions.openTab },
    {
      id: 'bookmarks-bar',
      label: 'Show bookmarks bar',
      icon: Bookmark,
      checked: bookmarksBarOpen,
      separatorBefore: true,
      onSelect: () => actions.setBookmarksBarOpen(!bookmarksBarOpen),
    },
    { id: 'desktop', label: 'Desktop view', icon: Monitor, checked: device === 'desktop', disabled: !open, separatorBefore: true, onSelect: () => actions.setDevice('desktop') },
    { id: 'tablet', label: 'Tablet view', icon: Tablet, checked: device === 'tablet', disabled: !open, onSelect: () => actions.setDevice('tablet') },
    { id: 'mobile', label: 'Phone view', icon: Smartphone, checked: device === 'mobile', disabled: !open, onSelect: () => actions.setDevice('mobile') },
    {
      id: 'record',
      label: state?.recording ? 'Stop recording' : 'Record my actions',
      icon: Circle,
      disabled: !open || (agentHasControl(state) && !state?.recording),
      separatorBefore: true,
      onSelect: () => actions.control(state?.recording ? 'stop-recording' : 'record'),
    },
    {
      id: 'save-recording',
      label: 'Save recorded flow',
      icon: Save,
      disabled: !open || !state?.recordedTemplates.length || locked,
      title: 'Saves the recording as a template once it includes extraction steps.',
      onSelect: actions.saveRecording,
    },
    {
      id: 'builder',
      label: 'Build template by picking elements',
      icon: MousePointer2,
      checked: builderOpen,
      disabled: !open || locked,
      onSelect: actions.toggleBuilder,
    },
    {
      id: 'embedded',
      label: 'Use built-in browser',
      icon: Monitor,
      checked: activeBackend === 'embedded',
      separatorBefore: true,
      onSelect: () => actions.switchBackend('embedded'),
    },
    {
      id: 'chrome',
      label: 'Use my Chrome',
      icon: Chrome,
      checked: activeBackend === 'chrome-extension',
      hint: activeBackend === 'chrome-extension' ? (bridgeConnected ? 'Connected' : 'Not connected') : undefined,
      onSelect: () => actions.switchBackend('chrome-extension'),
    },
    {
      id: 'popout',
      label: state?.poppedOut ? 'Dock back into panel' : 'Open in separate window',
      icon: state?.poppedOut ? Minimize2 : ExternalLink,
      disabled: !open,
      separatorBefore: true,
      onSelect: () => actions.control(state?.poppedOut ? 'dock' : 'popout'),
    },
    { id: 'settings', label: 'Browser settings', icon: Settings, onSelect: actions.openSettings },
    { id: 'close', label: 'Close all tabs', icon: X, danger: true, disabled: !open, onSelect: () => actions.control('close') },
  ];
}

/** Build the profile switcher menu: one entry per profile, then "Manage profiles…". */
export function buildProfileMenu({
  profiles,
  activeProfileId,
  locked,
  switchProfile,
  openSettings,
}: {
  profiles: readonly BrowserProfile[];
  activeProfileId: string | undefined;
  locked: boolean;
  switchProfile: (profileId: string) => void;
  openSettings: () => void;
}): ContextMenuItem[] {
  return [
    ...profiles.map((profile) => ({
      id: profile.id,
      label: profile.name,
      checked: profile.id === activeProfileId,
      disabled: locked,
      hint: profile.persistent ? undefined : 'Private',
      onSelect: () => switchProfile(profile.id),
    })),
    { id: 'manage', label: 'Manage profiles…', icon: Settings, separatorBefore: true, onSelect: openSettings },
  ];
}

/**
 * Next highlighted suggestion for an arrow key, or `null` when the key does not
 * move the highlight. `-1` means "nothing highlighted" (the typed address).
 * ArrowDown from the last entry and ArrowUp from the first return to `-1`.
 */
export function nextOmniboxHighlight(current: number, count: number, key: string): number | null {
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return null;
  if (count <= 0) return -1;
  const from = current >= 0 && current < count ? current : -1;
  if (key === 'ArrowDown') return from + 1 >= count ? -1 : from + 1;
  return from === -1 ? count - 1 : from - 1;
}
