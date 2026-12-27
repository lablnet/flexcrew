import { describe, expect, it, vi } from 'vitest';
import type { DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import type { BrowserProfile } from '@flexcrew/core/types/browserProfiles.js';
import {
  agentHasControl,
  buildAgentBar,
  buildBrowserMenu,
  buildProfileMenu,
  isBrowserLocked,
  nextOmniboxHighlight,
  siteIndicator,
  type BrowserMenuInput,
} from './browserChrome.js';

function browserState(overrides: Partial<DataHubBrowserState> = {}): DataHubBrowserState {
  return {
    sessionName: 'chat-1',
    open: true,
    url: 'https://example.com/',
    title: 'Example',
    loading: false,
    paused: false,
    recording: false,
    canGoBack: false,
    canGoForward: false,
    recordedTemplates: [],
    preview: [],
    ...overrides,
  };
}

const execution = (status: NonNullable<DataHubBrowserState['execution']>['status']) => ({ status, message: '' });

describe('isBrowserLocked', () => {
  it('is unlocked for an idle page', () => {
    expect(isBrowserLocked(null, false)).toBe(false);
    expect(isBrowserLocked(browserState(), false)).toBe(false);
    expect(isBrowserLocked(browserState({ execution: execution('completed') }), false)).toBe(false);
  });
  it('locks while busy, during a handoff and while a run is running or waiting', () => {
    expect(isBrowserLocked(null, true)).toBe(true);
    expect(
      isBrowserLocked(
        browserState({ handoff: { kind: 'login', message: 'Sign in', startedAt: 1 } as DataHubBrowserState['handoff'] }),
        false
      )
    ).toBe(true);
    expect(isBrowserLocked(browserState({ execution: execution('running') }), false)).toBe(true);
    expect(isBrowserLocked(browserState({ execution: execution('waiting') }), false)).toBe(true);
  });
});

describe('siteIndicator', () => {
  it('reports none without a page', () => {
    expect(siteIndicator(null)).toBe('none');
    expect(siteIndicator(browserState({ url: '' }))).toBe('none');
  });
  it('prefers site rules over the scheme', () => {
    expect(siteIndicator(browserState({ sitePermission: 'block' }))).toBe('blocked');
    expect(siteIndicator(browserState({ sitePermission: 'ask', url: 'http://x.test/' }))).toBe('ask');
  });
  it('distinguishes https from other schemes', () => {
    expect(siteIndicator(browserState())).toBe('secure');
    expect(siteIndicator(browserState({ url: 'http://example.com/' }))).toBe('insecure');
  });
});

describe('buildAgentBar', () => {
  it('is hidden while the browser is closed', () => {
    expect(buildAgentBar(null, vi.fn())).toBeNull();
    expect(buildAgentBar(browserState({ open: false }), vi.fn())).toBeNull();
  });
  it('maps each control state to a tone and action', () => {
    const control = vi.fn();
    const handoff = { kind: 'captcha', message: 'Verify', startedAt: 1 } as DataHubBrowserState['handoff'];
    const waiting = buildAgentBar(browserState({ handoff, recording: true }), control);
    expect(waiting?.tone).toBe('waiting');
    waiting?.onAction?.();
    expect(control).toHaveBeenLastCalledWith('resume');

    const recording = buildAgentBar(browserState({ recording: true }), control);
    expect(recording?.tone).toBe('recording');
    recording?.onAction?.();
    expect(control).toHaveBeenLastCalledWith('stop-recording');

    const manual = buildAgentBar(browserState({ paused: true, pauseReason: 'hidden' }), control);
    expect(manual).toMatchObject({ tone: 'manual', message: 'Agent paused while the browser was hidden.' });

    const agent = buildAgentBar(browserState({ controller: 'agent' }), control);
    expect(agent).toMatchObject({ tone: 'agent', actionLabel: 'Take control' });
    agent?.onAction?.();
    expect(control).toHaveBeenLastCalledWith('take-control');

    const user = buildAgentBar(browserState({ controller: 'user' }), control);
    expect(user).toMatchObject({ tone: 'manual', actionLabel: 'Give back control' });
    user?.onAction?.();
    expect(control).toHaveBeenLastCalledWith('resume');
  });
  it('says who controls the agent\'s tab in the user\'s Chrome, also with no page open here', () => {
    const control = vi.fn();
    const agent = buildAgentBar(browserState({ open: false, chromeController: 'agent' }), control);
    expect(agent).toMatchObject({ tone: 'agent', actionLabel: 'Take control' });
    agent?.onAction?.();
    expect(control).toHaveBeenLastCalledWith('take-control');
    const user = buildAgentBar(browserState({ controller: 'none', chromeController: 'user' }), control);
    expect(user).toMatchObject({ tone: 'manual', actionLabel: 'Give back control' });
    user?.onAction?.();
    expect(control).toHaveBeenLastCalledWith('resume');
    expect(buildAgentBar(browserState({ open: false, chromeController: 'none' }), control)).toBeNull();
  });
  it('keeps a bar without a button when nobody is working, so the page never changes size', () => {
    const idle = buildAgentBar(browserState({ controller: 'none' }), vi.fn());
    expect(idle?.tone).toBe('idle');
    expect(idle?.actionLabel).toBeUndefined();
  });
  it('locks the page controls only while the agent has control; a sign-in stays with the user', () => {
    const handoff = { kind: 'login', message: 'Sign in', startedAt: 1 } as DataHubBrowserState['handoff'];
    expect(agentHasControl(browserState({ controller: 'agent' }))).toBe(true);
    expect(isBrowserLocked(browserState({ controller: 'agent' }), false)).toBe(true);
    expect(agentHasControl(browserState({ controller: 'agent', handoff }))).toBe(false);
    for (const controller of ['none', 'user', undefined] as const) {
      expect(isBrowserLocked(browserState({ controller }), false)).toBe(false);
    }
  });
});

describe('buildBrowserMenu', () => {
  function menuInput(overrides: Partial<BrowserMenuInput> = {}): BrowserMenuInput {
    return {
      state: browserState(),
      locked: false,
      builderOpen: false,
      bookmarksBarOpen: true,
      activeBackend: 'embedded',
      bridgeConnected: false,
      actions: {
        openTab: vi.fn(),
        setBookmarksBarOpen: vi.fn(),
        setDevice: vi.fn(),
        control: vi.fn(),
        saveRecording: vi.fn(),
        toggleBuilder: vi.fn(),
        switchBackend: vi.fn(),
        openSettings: vi.fn(),
      },
      ...overrides,
    };
  }
  const byId = (items: ReturnType<typeof buildBrowserMenu>, id: string) => {
    const item = items.find((entry) => entry.id === id);
    if (!item) throw new Error(`missing ${id}`);
    return item;
  };

  it('disables page actions while the browser is closed', () => {
    const items = buildBrowserMenu(menuInput({ state: browserState({ open: false }) }));
    for (const id of ['desktop', 'tablet', 'mobile', 'record', 'save-recording', 'builder', 'popout', 'close']) {
      expect(byId(items, id).disabled).toBe(true);
    }
    expect(byId(items, 'new-tab').disabled).toBe(false);
  });

  it('disables new tab, saving and the builder while locked', () => {
    const items = buildBrowserMenu(
      menuInput({ locked: true, state: browserState({ recordedTemplates: [{}] as DataHubBrowserState['recordedTemplates'] }) })
    );
    expect(byId(items, 'new-tab').disabled).toBe(true);
    expect(byId(items, 'save-recording').disabled).toBe(true);
    expect(byId(items, 'builder').disabled).toBe(true);
  });

  it('checks the current device and backend and shows the bridge status', () => {
    const items = buildBrowserMenu(
      menuInput({ state: browserState({ device: 'tablet' }), activeBackend: 'chrome-extension', bridgeConnected: true })
    );
    expect(byId(items, 'tablet').checked).toBe(true);
    expect(byId(items, 'desktop').checked).toBe(false);
    expect(byId(items, 'chrome').checked).toBe(true);
    expect(byId(items, 'chrome').hint).toBe('Connected');
    expect(byId(items, 'embedded').checked).toBe(false);
  });

  it('routes entries to the injected actions', () => {
    const input = menuInput({ state: browserState({ recording: true, poppedOut: true }) });
    const items = buildBrowserMenu(input);
    byId(items, 'bookmarks-bar').onSelect();
    expect(input.actions.setBookmarksBarOpen).toHaveBeenCalledWith(false);
    byId(items, 'mobile').onSelect();
    expect(input.actions.setDevice).toHaveBeenCalledWith('mobile');
    byId(items, 'record').onSelect();
    expect(input.actions.control).toHaveBeenLastCalledWith('stop-recording');
    byId(items, 'popout').onSelect();
    expect(input.actions.control).toHaveBeenLastCalledWith('dock');
    byId(items, 'chrome').onSelect();
    expect(input.actions.switchBackend).toHaveBeenCalledWith('chrome-extension');
    byId(items, 'close').onSelect();
    expect(input.actions.control).toHaveBeenLastCalledWith('close');
    byId(items, 'settings').onSelect();
    expect(input.actions.openSettings).toHaveBeenCalled();
  });
});

describe('buildProfileMenu', () => {
  const profiles = [
    { id: 'default', name: 'Default', persistent: true },
    { id: 'isolated', name: 'Isolated', persistent: false },
  ] as BrowserProfile[];

  it('lists profiles, marks the active one and ends with Manage', () => {
    const switchProfile = vi.fn();
    const items = buildProfileMenu({ profiles, activeProfileId: 'isolated', locked: true, switchProfile, openSettings: vi.fn() });
    expect(items.map((item) => item.id)).toEqual(['default', 'isolated', 'manage']);
    expect(items[1]).toMatchObject({ checked: true, disabled: true, hint: 'Private' });
    expect(items[0]).toMatchObject({ checked: false, hint: undefined });
    items[0].onSelect();
    expect(switchProfile).toHaveBeenCalledWith('default');
  });
});

describe('nextOmniboxHighlight', () => {
  it('ignores keys other than the vertical arrows', () => {
    expect(nextOmniboxHighlight(0, 3, 'Enter')).toBeNull();
    expect(nextOmniboxHighlight(0, 3, 'ArrowLeft')).toBeNull();
  });
  it('moves down through the list and back to the typed address', () => {
    expect(nextOmniboxHighlight(-1, 3, 'ArrowDown')).toBe(0);
    expect(nextOmniboxHighlight(1, 3, 'ArrowDown')).toBe(2);
    expect(nextOmniboxHighlight(2, 3, 'ArrowDown')).toBe(-1);
  });
  it('moves up from the typed address to the last entry', () => {
    expect(nextOmniboxHighlight(-1, 3, 'ArrowUp')).toBe(2);
    expect(nextOmniboxHighlight(0, 3, 'ArrowUp')).toBe(-1);
  });
  it('recovers from an out-of-range highlight and empty lists', () => {
    expect(nextOmniboxHighlight(7, 3, 'ArrowDown')).toBe(0);
    expect(nextOmniboxHighlight(0, 0, 'ArrowDown')).toBe(-1);
  });
});
