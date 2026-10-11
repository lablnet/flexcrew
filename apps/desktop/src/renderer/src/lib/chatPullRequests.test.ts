import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { subscribeAppCommands } from './appCommands.js';
import { chatPullRequestBadge, parseChatPullRequest, readChatPullRequest, rememberChatPullRequest, forgetChatPullRequest, pruneChatPullRequests } from './chatPullRequests.js';

const view: PullRequestView = {
  mode: 'api', branch: 'feature', base: 'main', autoFix: false, checks: null,
  capabilities: { checks: true, failedLog: true, reviewComments: true, autoMerge: true },
  pullRequest: { number: 522, title: 'Browser support', url: 'https://github.com/a/b/pull/522', state: 'open', draft: false, head: 'feature', base: 'main', autoMerge: false },
};

beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
    key: (index: number) => [...entries.keys()][index] ?? null,
    get length() { return entries.size; },
  } });
});
afterEach(() => vi.unstubAllGlobals());

describe('chat PR badges', () => {
  it('distinguishes open, draft, merged and closed PRs independently from CI status', () => {
    expect(chatPullRequestBadge(view)).toEqual({ state: 'open', label: 'Open pull request #522: Browser support' });
    for (const state of ['open', 'merged', 'closed'] as const) {
      expect(chatPullRequestBadge({ ...view, pullRequest: { ...view.pullRequest!, state, draft: true } })?.state).toBe(state === 'open' ? 'draft' : state);
    }
    expect(chatPullRequestBadge({ ...view, pullRequest: null })).toBeNull();
  });
  it('saves separate states by chat and notifies the sidebar when state changes', () => {
    const changed: string[] = [];
    const unsubscribe = subscribeAppCommands(command => { if (command.type === 'chat-pull-request-changed') changed.push(command.sessionName); });
    try {
      rememberChatPullRequest('code-one', view);
      rememberChatPullRequest('code-one', view);
      rememberChatPullRequest('code-two', { ...view, pullRequest: { ...view.pullRequest!, state: 'closed' } });
      rememberChatPullRequest('code-one', { ...view, pullRequest: { ...view.pullRequest!, state: 'merged' } });
      expect(readChatPullRequest('code-one')?.state).toBe('merged');
      expect(readChatPullRequest('code-two')?.state).toBe('closed');
      expect(changed).toEqual(['code-one', 'code-two', 'code-one']);
      rememberChatPullRequest('code-one', { ...view, mode: 'browser', pullRequest: null });
      expect(readChatPullRequest('code-one')?.state).toBe('merged');
      rememberChatPullRequest('code-two', { ...view, pullRequest: null });
      expect(readChatPullRequest('code-two')).toBeNull();
    } finally { unsubscribe(); }
  });
  it('forgets deleted chats and prunes entries not in the saved list', () => {
    rememberChatPullRequest('one', view);
    rememberChatPullRequest('two', view);
    pruneChatPullRequests(['one']);
    expect(readChatPullRequest('one')?.state).toBe('open');
    expect(readChatPullRequest('two')).toBeNull();
    forgetChatPullRequest('one');
    expect(readChatPullRequest('one')).toBeNull();
  });
  it('rejects corrupt or unbounded saved values', () => {
    for (const raw of ['bad json', 'null', '{}', '{"state":"unknown","label":"test"}', JSON.stringify({ state: 'open', label: 'x'.repeat(241) })]) {
      expect(parseChatPullRequest(raw)).toBeNull();
    }
    expect(parseChatPullRequest('{"state":"merged","label":"Merged #522"}')).toEqual({ state: 'merged', label: 'Merged #522' });
  });
});
