import { describe, expect, it } from 'vitest';
import { findPullRequest, isBranch, isRepo, summarizeChecks } from '../../src/apps/integrations/service/github.js';

describe('input checks', () => {
  it('accepts owner/repo and branch names, refuses path tricks', () => {
    expect(isRepo('lablnet/flexcrew')).toBe(true);
    for (const bad of ['a', 'a/b/c', '../x/y', 'a/..', 'a b/c', 'a/b?x=1']) expect(isRepo(bad)).toBe(false);
    expect(isBranch('feat/web-desktop-parity')).toBe(true);
    for (const bad of ['', 'a..b', 'a b', 'a?x', 'x#y']) expect(isBranch(bad)).toBe(false);
  });
});

describe('summarizeChecks', () => {
  it('counts outcomes', () => {
    expect(summarizeChecks([{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'skipped' }, { status: 'completed', conclusion: 'failure' }, { status: 'in_progress' }]))
      .toEqual({ total: 4, passed: 2, failed: 1, running: 1 });
  });
});

describe('findPullRequest', () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  it('reads the pull request and its checks with the token', async () => {
    const seen: string[] = [];
    let auth = '';
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push(url); auth = String((init.headers as Record<string, string>).Authorization);
      if (url.includes('/pulls?head=')) return json([{ number: 7, state: 'open' }]);
      if (url.endsWith('/pulls/7')) return json({ number: 7, title: 'Add x', html_url: 'https://github.com/o/r/pull/7', state: 'open', draft: false, mergeable_state: 'clean', head: { sha: 'abc' } });
      return json({ check_runs: [{ status: 'completed', conclusion: 'success' }] });
    }) as never;
    const pr = await findPullRequest(fetchImpl, 'tok', 'o/r', 'feat/x');
    expect(pr).toMatchObject({ number: 7, state: 'open', mergeState: 'clean', checks: { total: 1, passed: 1 } });
    expect(seen[0]).toContain('head=o%3Afeat%2Fx');
    expect(auth).toBe('Bearer tok');
  });
  it('returns null when there is no pull request, and explains a refused token', async () => {
    expect(await findPullRequest((async () => json([])) as never, 't', 'o/r', 'b')).toBeNull();
    await expect(findPullRequest((async () => json({}, 401)) as never, 't', 'o/r', 'b')).rejects.toThrow('refused the token');
  });
});
