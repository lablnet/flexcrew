import { describe, expect, it } from 'vitest';
import { describePullRequest, normalizeRepo } from './pullRequest.js';
import type { PullRequestStatus } from './types.js';

const pr = (over: Partial<PullRequestStatus> = {}): PullRequestStatus => ({ number: 1, title: 't', url: 'u', state: 'open', draft: false, mergeState: 'clean', checks: { total: 3, passed: 3, failed: 0, running: 0 }, ...over });

describe('describePullRequest', () => {
  it('is good when open, clean and all checks passed', () => expect(describePullRequest(pr())).toEqual({ text: 'Open · all 3 checks passed', tone: 'good' }));
  it('is bad with failing checks or conflicts', () => {
    expect(describePullRequest(pr({ checks: { total: 3, passed: 1, failed: 2, running: 0 } })).tone).toBe('bad');
    expect(describePullRequest(pr({ mergeState: 'dirty' })).text).toContain('merge conflicts');
  });
  it('warns while checks run', () => expect(describePullRequest(pr({ checks: { total: 2, passed: 1, failed: 0, running: 1 } })).tone).toBe('warn'));
  it('handles merged, closed, draft and no checks', () => {
    expect(describePullRequest(pr({ state: 'merged' })).text).toBe('Merged');
    expect(describePullRequest(pr({ state: 'closed' })).tone).toBe('neutral');
    expect(describePullRequest(pr({ draft: true, checks: { total: 0, passed: 0, failed: 0, running: 0 } })).text).toBe('Draft · no checks');
  });
});

describe('normalizeRepo', () => {
  it('accepts owner/repo and GitHub addresses', () => {
    expect(normalizeRepo('o/r')).toBe('o/r');
    expect(normalizeRepo('https://github.com/o/r.git')).toBe('o/r');
    expect(normalizeRepo('https://github.com/o/r/')).toBe('o/r');
  });
  it('refuses anything else', () => { for (const bad of ['', 'o', 'a/b/c', 'https://evil.test/o/r']) expect(normalizeRepo(bad)).toBeNull(); });
});
