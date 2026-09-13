import { describe, expect, it } from 'vitest';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { isOpenablePullRequestUrl, pullRequestBarModel } from './pullRequest.js';

const caps = { checks: true, failedLog: true, reviewComments: true, autoMerge: true };
const base: PullRequestView = { mode: 'api', hostKind: 'github', host: 'github.com', branch: 'feat/x', base: 'main', pullRequest: null, checks: null, capabilities: caps, autoFix: false };
const pr = { number: 7, url: 'https://github.com/a/b/pull/7', title: 't', state: 'open' as const, draft: false, head: 'feat/x', base: 'main', autoMerge: false };
const checks = (state: 'failing' | 'pending' | 'passing', text: string) => ({ state, text, total: 2, failing: [], pending: 0 });

describe('failing checks', () => {
  it('names at most five failing checks, each cut short, and none otherwise', () => {
    const failing = Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: `check-${i}-${'x'.repeat(80)}`, state: 'failing' as const }));
    const model = pullRequestBarModel({ ...base, pullRequest: pr, checks: { ...checks('failing', '8 of 8 checks failed'), failing } }, false);
    expect(model.failingChecks).toHaveLength(5);
    expect(model.failingChecks.every(name => name.length <= 60)).toBe(true);
    expect(pullRequestBarModel({ ...base, pullRequest: pr, checks: checks('passing', 'All 2 checks passed') }, false).failingChecks).toEqual([]);
    expect(pullRequestBarModel(null, false).failingChecks).toEqual([]);
  });
});

describe('pullRequestBarModel', () => {
  it('shows loading and nothing to do', () => {
    expect(pullRequestBarModel(null, true)).toMatchObject({ text: 'Checking for a pull request…', canCreate: false });
    expect(pullRequestBarModel({ ...base, mode: 'none', reason: 'You are on main.' }, false)).toMatchObject({ text: 'No pull request', hint: 'You are on main.', canCreate: false });
  });
  it('offers create, or push-and-open for a host without an adapter', () => {
    expect(pullRequestBarModel(base, false)).toMatchObject({ text: 'feat/x → main', canCreate: true, createLabel: 'Create pull request' });
    const browser = pullRequestBarModel({ ...base, mode: 'browser', hostKind: 'bitbucket-cloud' }, false);
    expect(browser).toMatchObject({ canCreate: true, createLabel: 'Push and open page' });
    expect(browser.hint).toContain('Bitbucket');
  });
  it('asks what kind of server it is only when the host could not be named', () => {
    expect(pullRequestBarModel({ ...base, mode: 'browser', hostKind: 'unknown', host: 'git.example.com' }, false).askHostKind).toEqual({ host: 'git.example.com' });
    expect(pullRequestBarModel({ ...base, mode: 'browser', hostKind: 'bitbucket-cloud', reason: 'Create a repository or workspace access token' }, false).askToken).toMatchObject({ kind: 'bitbucket-cloud' });
    expect(pullRequestBarModel({ ...base, mode: 'browser', hostKind: 'github', reason: 'access token' }, false).askToken).toBeUndefined();
    expect(pullRequestBarModel({ ...base, mode: 'browser', hostKind: 'bitbucket-server', host: 'git.example.com' }, false).askHostKind).toBeUndefined();
  });
  it('describes an open pull request and offers only what the host supports', () => {
    expect(pullRequestBarModel({ ...base, pullRequest: pr, checks: checks('failing', '1 of 2 checks failed') }, false)).toMatchObject({ text: '1 of 2 checks failed', tone: 'bad', link: { label: '#7' }, canAutoFix: true, canMergeWhenReady: true, canCreate: false });
    expect(pullRequestBarModel({ ...base, pullRequest: { ...pr, autoMerge: true }, checks: checks('pending', '1 of 2 checks running') }, false)).toMatchObject({ text: '1 of 2 checks running · merges when ready', tone: 'busy', canMergeWhenReady: false });
    expect(pullRequestBarModel({ ...base, pullRequest: { ...pr, draft: true }, checks: checks('passing', 'All 2 checks passed') }, false)).toMatchObject({ text: 'Draft · All 2 checks passed', tone: 'good', canMergeWhenReady: false });
    expect(pullRequestBarModel({ ...base, pullRequest: pr, capabilities: { ...caps, autoMerge: false, checks: false } }, false)).toMatchObject({ text: 'Open', canAutoFix: false, canMergeWhenReady: false });
  });
  it('shows merged and closed', () => {
    expect(pullRequestBarModel({ ...base, pullRequest: { ...pr, state: 'merged' } }, false)).toMatchObject({ text: 'Merged', canCreate: false });
    expect(pullRequestBarModel({ ...base, pullRequest: { ...pr, state: 'closed' } }, false)).toMatchObject({ text: 'Closed', canCreate: true });
  });
  it('opens only https pages', () => {
    expect(isOpenablePullRequestUrl('https://github.com/a/b/pull/7')).toBe(true);
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'http://x', 'nonsense']) expect(isOpenablePullRequestUrl(bad)).toBe(false);
  });
});
