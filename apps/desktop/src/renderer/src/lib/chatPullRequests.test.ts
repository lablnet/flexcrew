import { describe, expect, it } from 'vitest';
import { chatPullRequestFrom, type ChatPullRequest } from '@flexcrew/core/services/git/chatPullRequests.js';
import { chatPullRequestBadge, MENU_PULL_REQUESTS, otherChatPullRequests, pullRequestLinkLookup, pullRequestMenuEntries } from './chatPullRequests.js';
import { createChatPullRequestsStore, forgetLegacyPullRequestBadges } from './chatPullRequestsStore.js';

const entry = (number: number, state: 'open' | 'merged' | 'closed' = 'open', title = `Change ${number}`): ChatPullRequest => chatPullRequestFrom({
  number, url: `https://github.com/acme/app/pull/${number}`, title, state, draft: false, head: `feat/${number}`, base: 'main', autoMerge: false,
}, 'created', new Date(Date.UTC(2026, 11, 1, 0, number)).toISOString())!;

describe('chat pull requests in the chat list', () => {
  it('shows one icon with the count and every pull request in its label', () => {
    expect(chatPullRequestBadge(undefined)).toBeUndefined();
    expect(chatPullRequestBadge([])).toBeUndefined();
    expect(chatPullRequestBadge([entry(1)])).toEqual({ state: 'open', count: 1, label: 'Open pull request acme/app#1: Change 1' });
    const badge = chatPullRequestBadge([entry(1, 'merged'), entry(2), entry(3, 'closed'), entry(4, 'merged'), entry(5, 'merged')])!;
    expect(badge.count).toBe(5);
    expect(badge.state).toBe('open');
    for (const number of [1, 2, 3, 4, 5]) expect(badge.label).toContain(`acme/app#${number}`);
  });

  it('lists the newest pull requests in the row menu, titles shortened', () => {
    const many = Array.from({ length: 9 }, (_, index) => entry(index + 1, 'open', index === 8 ? 'x'.repeat(80) : `Change ${index + 1}`));
    const entries = pullRequestMenuEntries(many);
    expect(entries).toHaveLength(MENU_PULL_REQUESTS);
    expect(entries[0]!.url).toBe('https://github.com/acme/app/pull/9');
    expect(entries[0]!.label.length).toBeLessThan(80);
    expect(entries[1]!.label).toBe('Open acme/app#8 · Change 8');
    expect(pullRequestMenuEntries(undefined)).toEqual([]);
  });

  it('keeps every chat\'s list from the host and tells its readers', () => {
    const store = createChatPullRequestsStore();
    let calls = 0;
    const stop = store.subscribe(() => { calls += 1; });
    store.replaceAll({ 'code-1': [entry(1)], 'code-2': [], 'code-3': 'junk' as never });
    expect([...store.snapshot().keys()]).toEqual(['code-1']);
    const before = store.snapshot();
    store.set('code-2', [entry(2), entry(3)]);
    expect(store.snapshot()).not.toBe(before);
    expect(store.get('code-2')).toHaveLength(2);
    store.set('code-2', []);
    expect(store.get('code-2')).toBeUndefined();
    store.forget('code-1');
    store.forget('code-1');
    expect(store.snapshot().size).toBe(0);
    stop();
    store.set('code-9', [entry(9)]);
    expect(calls).toBe(4);
  });

  it('removes the icons earlier versions kept in local storage', () => {
    const items = new Map([['flexcrew.chatPullRequest.v1.code-1', '{}'], ['flexcrew.chatPullRequest.v1.code-2', '{}'], ['flexcrew.dock.v1.code-1', '{}']]);
    const storage = {
      get length() { return items.size; },
      key: (index: number) => [...items.keys()][index] ?? null,
      removeItem: (key: string) => { items.delete(key); },
    };
    forgetLegacyPullRequestBadges(storage);
    expect([...items.keys()]).toEqual(['flexcrew.dock.v1.code-1']);
    forgetLegacyPullRequestBadges(undefined);
  });
});

describe('the pull request bar', () => {
  it('lists the chat\'s other pull requests, newest first, without the branch\'s own', () => {
    const list = [entry(1, 'merged'), entry(2), entry(3)];
    expect(otherChatPullRequests(list, 'https://github.com/acme/app/pull/3').map(item => [item.name, item.state])).toEqual([['acme/app#2', 'open'], ['acme/app#1', 'merged']]);
    expect(otherChatPullRequests(list, undefined)).toHaveLength(3);
    expect(otherChatPullRequests(undefined, undefined)).toEqual([]);
  });
});

describe('pull request chips in messages', () => {
  it('answers state and title for any address of a known pull request', () => {
    const lookup = pullRequestLinkLookup(new Map([['code-1', [entry(1, 'merged', 'Add login')]], ['code-2', [entry(2)]]]));
    expect(lookup('https://github.com/acme/app/pull/1/files')).toEqual({ state: 'merged', title: 'Add login' });
    expect(lookup('https://github.com/acme/app/pull/2')).toEqual({ state: 'open', title: 'Change 2' });
    expect(lookup('https://github.com/acme/app/pull/3')).toBeNull();
    expect(lookup('not a link')).toBeNull();
  });
});
