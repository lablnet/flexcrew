import { describe, expect, it, vi } from 'vitest';
import { createDeepLinkQueue, openDeepLink, type DeepLinkDeps } from './deepLinks.js';

function fakeDeps(over: Partial<DeepLinkDeps> = {}) {
  const calls: string[] = [];
  const deps: DeepLinkDeps = {
    resolveDirectory: async folder => (folder === '/work/app' ? '/real/work/app' : null),
    confirmFolder: async () => true,
    isReady: () => true,
    isBusy: () => false,
    sessionExists: async name => name === 'code-1',
    openCodeChat: async folder => { calls.push(`open:${folder ?? ''}`); },
    completeSignIn: async (code, state) => { calls.push(`signin:${code}:${state}`); return state === 'S'.repeat(20); },
    focus: () => { calls.push('focus'); },
    deliver: action => { calls.push(`deliver:${JSON.stringify(action)}`); },
    refuse: message => { calls.push(`refuse:${message}`); },
    ...over,
  };
  return { deps, calls };
}

describe('openDeepLink: browser sign-in', () => {
  const link = (state: string) => `flexcrew://auth/callback?code=${'c'.repeat(20)}&state=${state}`;
  it('hands a matching callback to the sign-in even while a task runs', async () => {
    const { deps, calls } = fakeDeps({ isBusy: () => true, isReady: () => false });
    expect(await openDeepLink(link('S'.repeat(20)), deps)).toBe('opened');
    expect(calls).toEqual(['focus', `signin:${'c'.repeat(20)}:${'S'.repeat(20)}`]);
  });
  it('tells the user when the sign-in did not match, and opens no chat', async () => {
    const { deps, calls } = fakeDeps();
    expect(await openDeepLink(link('X'.repeat(20)), deps)).toBe('refused');
    expect(calls.some((c) => c.startsWith('refuse:This sign-in link'))).toBe(true);
    expect(calls.some((c) => c.startsWith('open:') || c.startsWith('deliver:'))).toBe(false);
  });
});

describe('openDeepLink', () => {
  it('opens a new code chat in a confirmed folder and only pre-fills the prompt', async () => {
    const { deps, calls } = fakeDeps();
    expect(await openDeepLink('flexcrew://code/new?folder=%2Fwork%2Fapp&q=Fix%20it', deps)).toBe('opened');
    expect(calls).toEqual([
      'focus',
      'open:/real/work/app',
      'deliver:{"kind":"prefill-code","prompt":"Fix it"}',
    ]);
  });

  it('opens a chat in the confirmed folder for an issue link and starts nothing', async () => {
    const { deps, calls } = fakeDeps();
    expect(await openDeepLink('flexcrew://issue?folder=%2Fwork%2Fapp&number=7', deps)).toBe('opened');
    expect(calls).toEqual(['focus', 'open:/real/work/app', 'deliver:{"kind":"start-issue","number":7}']);
  });

  it('asks about the folder of an issue link and refuses a missing one or a busy host', async () => {
    const declined = fakeDeps({ confirmFolder: async () => false });
    expect(await openDeepLink('flexcrew://issue?folder=%2Fwork%2Fapp&number=7', declined.deps)).toBe('cancelled');
    const missing = fakeDeps();
    expect(await openDeepLink('flexcrew://issue?folder=%2Fnone&number=7', missing.deps)).toBe('refused');
    const busy = fakeDeps({ isBusy: () => true });
    expect(await openDeepLink('flexcrew://issue?folder=%2Fwork%2Fapp&number=7', busy.deps)).toBe('refused');
    expect(busy.calls.some(c => c.startsWith('open:'))).toBe(false);
  });

  it('does nothing when the user declines the folder', async () => {
    const { deps, calls } = fakeDeps({ confirmFolder: async () => false });
    expect(await openDeepLink('flexcrew://code/new?folder=%2Fwork%2Fapp&q=x', deps)).toBe('cancelled');
    expect(calls).toEqual(['focus']);
  });

  it('refuses a folder that does not exist without asking', async () => {
    const confirmFolder = vi.fn(async () => true);
    const { deps, calls } = fakeDeps({ confirmFolder });
    expect(await openDeepLink('flexcrew://code/new?folder=%2Fmissing', deps)).toBe('refused');
    expect(confirmFolder).not.toHaveBeenCalled();
    expect(calls.some(c => c.startsWith('open:'))).toBe(false);
    expect(calls.at(-1)).toMatch(/^refuse:.*does not exist/);
  });

  it('opens a new code chat without a folder without asking', async () => {
    const confirmFolder = vi.fn(async () => true);
    const { deps, calls } = fakeDeps({ confirmFolder });
    expect(await openDeepLink('flexcrew://code/new?q=hello', deps)).toBe('opened');
    expect(confirmFolder).not.toHaveBeenCalled();
    expect(calls).toContain('open:');
  });

  it('refuses a new chat while a task is running, also when it starts during the confirmation', async () => {
    const busy = fakeDeps({ isBusy: () => true });
    expect(await openDeepLink('flexcrew://code/new?q=x', busy.deps)).toBe('refused');
    expect(busy.calls.some(c => c.startsWith('open:'))).toBe(false);

    let running = false;
    const late = fakeDeps({ isBusy: () => running, confirmFolder: async () => { running = true; return true; } });
    expect(await openDeepLink('flexcrew://code/new?folder=%2Fwork%2Fapp', late.deps)).toBe('refused');
    expect(late.calls.some(c => c.startsWith('open:'))).toBe(false);
  });

  it('opens an existing chat and refuses an unknown one', async () => {
    const known = fakeDeps();
    expect(await openDeepLink('flexcrew://chat/code-1', known.deps)).toBe('opened');
    expect(known.calls).toEqual(['focus', 'deliver:{"kind":"open-chat","sessionName":"code-1"}']);

    const unknown = fakeDeps();
    expect(await openDeepLink('flexcrew://chat/code-2', unknown.deps)).toBe('refused');
    expect(unknown.calls.some(c => c.startsWith('deliver:'))).toBe(false);
  });

  it('refuses invalid links and links before setup, changing nothing', async () => {
    const invalid = fakeDeps();
    expect(await openDeepLink('flexcrew://code/new?send=1', invalid.deps)).toBe('refused');
    expect(invalid.calls.filter(c => !c.startsWith('refuse:'))).toEqual(['focus']);

    const early = fakeDeps({ isReady: () => false });
    expect(await openDeepLink('flexcrew://code/new', early.deps)).toBe('refused');
    expect(early.calls.some(c => c.startsWith('open:'))).toBe(false);
  });
});

describe('createDeepLinkQueue', () => {
  it('holds only the latest link until ready, then runs links in order', async () => {
    const seen: string[] = [];
    const queue = createDeepLinkQueue(async raw => { seen.push(raw); });
    queue.push('a');
    queue.push('b');
    expect(seen).toEqual([]);
    queue.markReady();
    queue.push('c');
    await queue.idle();
    expect(seen).toEqual(['b', 'c']);
  });

  it('keeps going after a link fails', async () => {
    const seen: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const queue = createDeepLinkQueue(async raw => { if (raw === 'bad') throw new Error('x'); seen.push(raw); });
    queue.markReady();
    queue.push('bad');
    queue.push('good');
    await queue.idle();
    expect(seen).toEqual(['good']);
    error.mockRestore();
  });
});
