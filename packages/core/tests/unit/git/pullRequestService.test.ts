import { describe, expect, it } from 'vitest';
import { createPullRequest, enableMergeWhenReady, pullRequestEvidence, pullRequestStatus, suggestPullRequestText, type PullRequestDeps } from '../../../src/services/git/pullRequestService.js';
import { GitHostError, type CliRunner, type GitHostPort, type PullRequest } from '../../../src/services/git/pullRequests.js';

const PR: PullRequest = { number: 3, url: 'https://github.com/a/b/pull/3', title: 't', state: 'open', draft: false, head: 'feat/x', base: 'main', autoMerge: false };

/** A fake repository: `git` answers from a table; a fake host adapter records what it is asked. */
function repo(options: { remote?: string | null; branch?: string | null; base?: string; ahead?: string; pushFails?: boolean; inside?: boolean; existing?: PullRequest | null; available?: boolean } = {}) {
  const calls: string[] = [];
  const run: CliRunner = async (command, args) => {
    const line = `${command} ${args.join(' ')}`;
    calls.push(line);
    const ok = (stdout: string) => ({ code: 0, stdout, stderr: '' });
    const fail = (stderr = '') => ({ code: 1, stdout: '', stderr });
    if (line.includes('--is-inside-work-tree')) return options.inside === false ? fail() : ok('true\n');
    if (line.includes('remote get-url origin')) return options.remote === null ? fail() : ok(`${options.remote ?? 'git@github.com:a/b.git'}\n`);
    if (line.includes('symbolic-ref --short -q HEAD')) return options.branch === null ? fail() : ok(`${options.branch ?? 'feat/x'}\n`);
    if (line.includes('refs/remotes/origin/HEAD')) return options.base ? ok(`origin/${options.base}\n`) : fail();
    if (line.includes('rev-list --count')) return ok(`${options.ahead ?? '2'}\n`);
    if (line.startsWith('git push')) return options.pushFails ? fail('remote: Permission denied') : ok('');
    if (line.includes('log --format=%s')) return ok('second commit\nfirst commit\n');
    return fail('unexpected');
  };
  const created: unknown[] = [];
  let autoMerged = 0;
  const adapter: GitHostPort = {
    kind: 'github',
    capabilities: { checks: true, failedLog: true, reviewComments: true, autoMerge: true },
    availability: async () => (options.available === false ? { ok: false, reason: 'Run "gh auth login".' } : { ok: true }),
    findPullRequest: async () => options.existing ?? null,
    createPullRequest: async (_cwd, draft) => { created.push(draft); return PR; },
    getChecks: async () => [{ id: 'c1', name: 'build', state: 'failing' }, { id: 'c2', name: 'lint', state: 'passing' }],
    listReviewComments: async () => [{ id: 'r1', author: 'ana', fromCollaborator: true, body: 'fix' }],
    getFailedLog: async () => 'boom',
    enableAutoMerge: async () => { autoMerged++; },
  };
  const deps: PullRequestDeps = { run, adapter: kind => (kind === 'github' ? adapter : null) };
  return { deps, calls, created, autoMerged: () => autoMerged };
}

describe('pullRequestStatus', () => {
  it('explains why nothing can be done', async () => {
    expect(await pullRequestStatus('/r', repo({ inside: false }).deps)).toMatchObject({ mode: 'none', reason: expect.stringContaining('not a Git repository') });
    expect(await pullRequestStatus('/r', repo({ remote: null }).deps)).toMatchObject({ mode: 'none', reason: expect.stringContaining('origin') });
    expect(await pullRequestStatus('/r', repo({ branch: null }).deps)).toMatchObject({ mode: 'none', reason: expect.stringContaining('No branch') });
    expect(await pullRequestStatus('/r', repo({ branch: 'main' }).deps)).toMatchObject({ mode: 'none', reason: expect.stringContaining('You are on main') });
  });
  it('offers the web page for a host without an adapter or a signed-out CLI', async () => {
    expect(await pullRequestStatus('/r', repo({ remote: 'https://bitbucket.org/a/b.git' }).deps)).toMatchObject({ mode: 'browser', hostKind: 'bitbucket-cloud' });
    expect(await pullRequestStatus('/r', repo({ available: false }).deps)).toMatchObject({ mode: 'browser', reason: 'Run "gh auth login".' });
  });
  it('reports the pull request and its checks', async () => {
    expect(await pullRequestStatus('/r', repo().deps)).toMatchObject({ mode: 'api', branch: 'feat/x', base: 'main', pullRequest: null, checks: null });
    const status = await pullRequestStatus('/r', repo({ existing: PR, base: 'develop' }).deps);
    expect(status).toMatchObject({ mode: 'api', base: 'develop', pullRequest: { number: 3 }, checks: { state: 'failing', text: '1 of 2 checks failed' } });
  });
});

describe('createPullRequest', () => {
  it('pushes exactly the current branch, then creates', async () => {
    const { deps, calls, created } = repo();
    const result = await createPullRequest('/r', { title: ' Add x ', body: 'why', draft: true }, deps);
    expect(result).toEqual({ status: 'created', pullRequest: PR });
    expect(calls.find(call => call.startsWith('git push'))).toBe('git push --set-upstream origin refs/heads/feat/x:refs/heads/feat/x');
    expect(created).toEqual([{ title: 'Add x', body: 'why', head: 'feat/x', base: 'main', draft: true }]);
  });
  it('does not push with an empty title, on the base branch, or with nothing to send', async () => {
    for (const [options, input] of [[{}, { title: '', body: '' }], [{ branch: 'main' }, { title: 't', body: '' }], [{ ahead: '0' }, { title: 't', body: '' }]] as const) {
      const { deps, calls } = repo(options);
      await expect(createPullRequest('/r', input, deps)).rejects.toThrow(GitHostError);
      expect(calls.some(call => call.startsWith('git push'))).toBe(false);
    }
  });
  it('stops when the push fails and creates nothing', async () => {
    const { deps, created } = repo({ pushFails: true });
    await expect(createPullRequest('/r', { title: 't', body: '' }, deps)).rejects.toThrow(/Permission denied/);
    expect(created).toEqual([]);
  });
  it('returns the existing open pull request instead of a second one', async () => {
    const { deps, created } = repo({ existing: PR });
    expect(await createPullRequest('/r', { title: 't', body: '' }, deps)).toEqual({ status: 'created', pullRequest: PR });
    expect(created).toEqual([]);
  });
  it('pushes and hands over the web page when there is no adapter', async () => {
    const { deps, calls } = repo({ remote: 'https://bitbucket.org/a/b.git' });
    expect(await createPullRequest('/r', { title: 't', body: '' }, deps)).toEqual({ status: 'open-page', url: 'https://bitbucket.org/a/b/pull-requests/new?source=feat%2Fx&dest=main' });
    expect(calls.some(call => call.startsWith('git push'))).toBe(true);
    expect(await createPullRequest('/r', { title: 't', body: '' }, repo({ remote: 'https://git.example.com/a/b.git' }).deps)).toEqual({ status: 'open-page', url: 'https://git.example.com/a/b' });
  });
});

describe('the rest of the workflow', () => {
  it('suggests text from the commits, oldest first', async () => {
    expect(await suggestPullRequestText('/r', repo().deps)).toEqual({ title: 'X', body: '- first commit\n- second commit' });
  });
  it('turns on merge when ready only for an open pull request on a host that has it', async () => {
    const open = repo({ existing: PR });
    expect((await enableMergeWhenReady('/r', open.deps)).autoMerge).toBe(true);
    expect(open.autoMerged()).toBe(1);
    await expect(enableMergeWhenReady('/r', repo().deps)).rejects.toThrow(/no open pull request/);
    await expect(enableMergeWhenReady('/r', repo({ remote: 'https://bitbucket.org/a/b.git' }).deps)).rejects.toThrow(GitHostError);
  });
  it('collects failing checks with logs and comments', async () => {
    expect(await pullRequestEvidence('/r', repo().deps)).toBeNull();
    expect(await pullRequestEvidence('/r', repo({ existing: PR }).deps)).toMatchObject({ failing: [{ check: { id: 'c1' }, log: 'boom' }], comments: [{ id: 'r1' }] });
  });
});
