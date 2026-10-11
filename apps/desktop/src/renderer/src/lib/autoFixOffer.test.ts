import { describe, expect, it } from 'vitest';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { OFFER_CHECK_INTERVAL_MS, autoFixOffer, pullRequestChatTitle, shouldCheckOffer } from './autoFixOffer.js';

const caps = { checks: true, failedLog: true, reviewComments: true, autoMerge: true };
const pr = { number: 12, url: 'https://github.com/a/b/pull/12', title: 'Add things', state: 'open' as const, draft: false, head: 'feat/x', base: 'main', autoMerge: false };
const open: PullRequestView = { mode: 'api', hostKind: 'github', host: 'github.com', branch: 'feat/x', base: 'main', pullRequest: pr, checks: null, capabilities: caps, autoFix: false };

describe('autoFixOffer', () => {
  it('offers for an open pull request with Auto-fix off', () => {
    expect(autoFixOffer(open, null)).toEqual({ url: pr.url, label: '#12', title: 'Add things' });
  });

  it('does not offer without a pull request, or for one that is merged or closed', () => {
    expect(autoFixOffer(null, null)).toBeNull();
    expect(autoFixOffer({ ...open, pullRequest: null }, null)).toBeNull();
    expect(autoFixOffer({ ...open, pullRequest: { ...pr, state: 'merged' } }, null)).toBeNull();
    expect(autoFixOffer({ ...open, pullRequest: { ...pr, state: 'closed' } }, null)).toBeNull();
  });

  it('does not offer when Auto-fix is on or the host has no checks to watch', () => {
    expect(autoFixOffer({ ...open, autoFix: true }, null)).toBeNull();
    expect(autoFixOffer({ ...open, capabilities: { ...caps, checks: false } }, null)).toBeNull();
    expect(autoFixOffer({ ...open, mode: 'browser' }, null)).toBeNull();
  });

  it('is not asked again for a pull request the user answered, but is for a new one', () => {
    expect(autoFixOffer(open, pr.url)).toBeNull();
    expect(autoFixOffer(open, 'https://github.com/a/b/pull/11')).not.toBeNull();
  });

  it('cuts a long title short', () => {
    expect(autoFixOffer({ ...open, pullRequest: { ...pr, title: 'x'.repeat(500) } }, null)?.title).toHaveLength(120);
  });
});

describe('shouldCheckOffer', () => {
  const base = { enabled: true, processing: false, now: 1_000_000, lastCheckedAt: null };

  it('looks the first time, and never while the chat works or outside a Code chat', () => {
    expect(shouldCheckOffer(base)).toBe(true);
    expect(shouldCheckOffer({ ...base, processing: true })).toBe(false);
    expect(shouldCheckOffer({ ...base, enabled: false })).toBe(false);
    expect(shouldCheckOffer({ ...base, processing: true, forced: true })).toBe(false);
  });

  it('waits out the interval between looks', () => {
    expect(shouldCheckOffer({ ...base, lastCheckedAt: base.now - 1000 })).toBe(false);
    expect(shouldCheckOffer({ ...base, lastCheckedAt: base.now - OFFER_CHECK_INTERVAL_MS })).toBe(true);
  });

  it('looks again immediately after a short turn even if the last check was recent', () => {
    expect(shouldCheckOffer({ ...base, lastCheckedAt: base.now - 1000, forced: true })).toBe(true);
  });

  it('continues checking PR status for the sidebar after an offer was answered', () => {
    expect(shouldCheckOffer({ ...base, lastCheckedAt: 0 })).toBe(true);
    expect(autoFixOffer(open, pr.url)).toBeNull();
  });
});


describe('pull request chat title', () => {
  it('uses an open PR title for an unnamed chat', () => {
    expect(pullRequestChatTitle(open, '')).toBe('Add things');
  });
  it('preserves a chosen chat name and ignores missing or ended PRs', () => {
    expect(pullRequestChatTitle(open, 'My investigation')).toBeNull();
    expect(pullRequestChatTitle(null, '')).toBeNull();
    expect(pullRequestChatTitle({ ...open, pullRequest: { ...pr, state: 'closed' } }, '')).toBeNull();
  });
  it('normalizes and bounds titles through the session title contract', () => {
    expect(pullRequestChatTitle({ ...open, pullRequest: { ...pr, title: '  Fix \n  login  ' } }, '')).toBe('Fix login');
    expect(pullRequestChatTitle({ ...open, pullRequest: { ...pr, title: 'x'.repeat(100) } }, '')).toHaveLength(80);
    expect(pullRequestChatTitle({ ...open, pullRequest: { ...pr, title: '   ' } }, '')).toBeNull();
  });
});
