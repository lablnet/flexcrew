import { describe, expect, it } from 'vitest';
import { createAzureAdapter } from '../../../src/services/git/adapters/azureAdapter.js';
import { createBitbucketAdapter, curlQuote } from '../../../src/services/git/adapters/bitbucketAdapter.js';
import { createGiteaAdapter } from '../../../src/services/git/adapters/giteaAdapter.js';
import { gitHostAdapter } from '../../../src/services/git/runtime.js';
import { GitHostError, type CliRunner } from '../../../src/services/git/pullRequests.js';

type Call = { command: string; args: string[]; input?: string };
/** Answers each call from a list of [matcher, stdout]; records what was run. */
function fake(answers: Array<[RegExp, string | { code: number; stderr: string }]>) {
  const calls: Call[] = [];
  const run: CliRunner = async (command, args, options) => {
    calls.push({ command, args: [...args], input: options.input });
    const line = `${command} ${args.join(' ')}`;
    for (const [pattern, answer] of answers) {
      if (pattern.test(line) || (options.input && pattern.test(options.input))) {
        return typeof answer === 'string' ? { code: 0, stdout: answer, stderr: '' } : { code: answer.code, stdout: '', stderr: answer.stderr };
      }
    }
    return { code: 1, stdout: '', stderr: `unexpected: ${line}` };
  };
  return { run, calls };
}
const missing: CliRunner = async () => ({ code: null, stdout: '', stderr: '', missing: true });
const REMOTE = { owner: 'team', repo: 'app', host: 'codeberg.org' };

describe('Gitea adapter (tea)', () => {
  const pull = { number: 7, html_url: 'https://codeberg.org/team/app/pulls/7', title: 'WIP: Add login', state: 'open', merged: false, head: { ref: 'feat/login', sha: 'abc1234' }, base: { ref: 'main' } };

  it('finds the pull request of a branch and reads draft, head and base', async () => {
    const { run, calls } = fake([[/pulls\?state=all/, JSON.stringify([{ ...pull, head: { ref: 'other' } }, pull])]]);
    const found = await createGiteaAdapter(run, REMOTE).findPullRequest('/r', 'feat/login');
    expect(found).toMatchObject({ number: 7, state: 'open', draft: true, head: 'feat/login', base: 'main' });
    expect(calls[0]).toMatchObject({ command: 'tea' });
    expect(calls[0].args).toContain('repos/team/app/pulls?state=all&sort=recentupdate&limit=50');
  });

  it('says merged for a merged pull request and null when none matches', async () => {
    const { run } = fake([[/pulls\?state=all/, JSON.stringify([{ ...pull, state: 'closed', merged: true }])]]);
    expect((await createGiteaAdapter(run, REMOTE).findPullRequest('/r', 'feat/login'))?.state).toBe('merged');
    expect(await createGiteaAdapter(fake([[/pulls/, '[]']]).run, REMOTE).findPullRequest('/r', 'feat/login')).toBeNull();
  });

  it('creates with literal fields and marks a draft in the title', async () => {
    const { run, calls } = fake([[/-X POST/, JSON.stringify(pull)]]);
    await createGiteaAdapter(run, REMOTE).createPullRequest('/r', { title: 'Add login', body: 'Body', head: 'feat/login', base: 'main', draft: true });
    const args = calls[0].args;
    expect(args).toEqual(expect.arrayContaining(['-f', 'head=feat/login', 'base=main', 'title=WIP: Add login', 'body=Body'].flatMap(v => (v.includes('=') ? [v] : [v]))));
    expect(args.filter(a => a === '-f')).toHaveLength(4);
  });

  it('reads commit statuses as checks and refuses a branch that is not safe', async () => {
    const { run } = fake([
      [/pulls\/7$/, JSON.stringify(pull)],
      [/commits\/abc1234\/status/, JSON.stringify({ statuses: [{ id: 1, context: 'ci/build', status: 'failure', target_url: 'https://ci/1' }, { id: 2, context: 'ci/lint', status: 'success' }, { id: 3, context: 'ci/e2e', status: 'pending' }] })],
    ]);
    const adapter = createGiteaAdapter(run, REMOTE);
    const checks = await adapter.getChecks('/r', { number: 7, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false });
    expect(checks.map(c => [c.name, c.state])).toEqual([['ci/build', 'failing'], ['ci/lint', 'passing'], ['ci/e2e', 'pending']]);
    await expect(adapter.findPullRequest('/r', '--exec=evil')).rejects.toBeInstanceOf(GitHostError);
  });

  it('turns on merge when checks succeed, lists issues, and explains a missing tea', async () => {
    const { run, calls } = fake([
      [/merge$|merge_when/, '{}'],
      [/issues\?type=issues/, JSON.stringify([{ number: 4, title: 'Bug', html_url: 'https://codeberg.org/team/app/issues/4' }])],
    ]);
    const adapter = createGiteaAdapter(run, REMOTE);
    await adapter.enableAutoMerge('/r', { number: 7, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false });
    expect(calls[0].args).toContain('merge_when_checks_succeed=true');
    expect(await adapter.listIssues!('/r', { label: 'bot' })).toEqual([{ number: 4, title: 'Bug', url: 'https://codeberg.org/team/app/issues/4' }]);
    expect(await createGiteaAdapter(missing, REMOTE).availability('/r')).toMatchObject({ ok: false, reason: expect.stringContaining('tea') });
  });

  it('is available only when tea is signed in to this host', async () => {
    const yes = fake([[/logins list/, JSON.stringify([{ name: 'cb', url: 'https://codeberg.org' }])]]);
    expect(await createGiteaAdapter(yes.run, REMOTE).availability('/r')).toEqual({ ok: true });
    const other = fake([[/logins list/, JSON.stringify([{ name: 'x', url: 'https://gitea.example' }])]]);
    expect(await createGiteaAdapter(other.run, REMOTE).availability('/r')).toMatchObject({ ok: false });
  });
});

describe('Azure DevOps adapter (az)', () => {
  const remote = { owner: 'contoso/web', repo: 'site' };
  const pr = { pullRequestId: 12, title: 'Add search', status: 'active', isDraft: false, sourceRefName: 'refs/heads/feat/search', targetRefName: 'refs/heads/main', repository: { webUrl: 'https://dev.azure.com/contoso/web/_git/site' }, autoCompleteSetBy: { id: 'u' } };

  it('scopes every call to the organisation, project and repository from the remote', async () => {
    const { run, calls } = fake([[/pr list/, JSON.stringify([pr])]]);
    const found = await createAzureAdapter(run, remote).findPullRequest('/r', 'feat/search');
    expect(found).toEqual({ number: 12, url: 'https://dev.azure.com/contoso/web/_git/site/pullrequest/12', title: 'Add search', state: 'open', draft: false, head: 'feat/search', base: 'main', autoMerge: true });
    expect(calls[0].args).toEqual(expect.arrayContaining(['--organization', 'https://dev.azure.com/contoso', '--project', 'web', '--repository', 'site', '--source-branch', 'feat/search']));
  });

  it('maps completed to merged and abandoned to closed; empty list is null', async () => {
    expect((await createAzureAdapter(fake([[/pr list/, JSON.stringify([{ ...pr, status: 'completed' }])]]).run, remote).findPullRequest('/r', 'b'))?.state).toBe('merged');
    expect((await createAzureAdapter(fake([[/pr list/, JSON.stringify([{ ...pr, status: 'abandoned' }])]]).run, remote).findPullRequest('/r', 'b'))?.state).toBe('closed');
    expect(await createAzureAdapter(fake([[/pr list/, '[]']]).run, remote).findPullRequest('/r', 'b')).toBeNull();
  });

  it('creates a draft with the title and description as plain arguments', async () => {
    const { run, calls } = fake([[/pr create/, JSON.stringify(pr)]]);
    await createAzureAdapter(run, remote).createPullRequest('/r', { title: 'Add search', body: 'Line1\nLine2', head: 'feat/search', base: 'main', draft: true });
    expect(calls[0].args).toEqual(expect.arrayContaining(['--title', 'Add search', '--description', 'Line1\nLine2', '--draft', 'true']));
  });

  it('reads policy evaluations as checks and turns on auto-complete', async () => {
    const { run, calls } = fake([[/policy list/, JSON.stringify([
      { evaluationId: 'a', status: 'approved', configuration: { settings: { displayName: 'Build' } } },
      { evaluationId: 'b', status: 'rejected', configuration: { type: { displayName: 'Minimum reviewers' } } },
      { evaluationId: 'c', status: 'running', configuration: { type: { displayName: 'Status' } } },
      { evaluationId: 'd', status: 'notApplicable', configuration: {} },
    ])], [/pr update/, '{}']]);
    const adapter = createAzureAdapter(run, remote);
    const checks = await adapter.getChecks('/r', { number: 12, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false });
    expect(checks.map(c => [c.name, c.state])).toEqual([['Build', 'passing'], ['Minimum reviewers', 'failing'], ['Status', 'pending'], ['policy', 'skipped']]);
    await adapter.enableAutoMerge('/r', { number: 12, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false });
    expect(calls.at(-1)!.args).toEqual(expect.arrayContaining(['--auto-complete', 'true', '--id', '12']));
  });

  it('explains how to install az and how to sign in', async () => {
    expect(await createAzureAdapter(missing, remote).availability('/r')).toMatchObject({ ok: false, reason: expect.stringContaining('azure-devops') });
    const signedOut = fake([[/account show/, { code: 1, stderr: 'Please run az login' }]]);
    expect(await createAzureAdapter(signedOut.run, remote).availability('/r')).toMatchObject({ ok: false, reason: expect.stringContaining('az login') });
  });
});

describe('Bitbucket Cloud adapter (REST through curl)', () => {
  const remote = { owner: 'acme', repo: 'api' };
  const TOKEN = 'secret-token-123';
  const pr = { id: 5, title: 'Fix', state: 'OPEN', draft: false, links: { html: { href: 'https://bitbucket.org/acme/api/pull-requests/5' } }, source: { branch: { name: 'feat/x' } }, destination: { branch: { name: 'main' } } };

  it('keeps the token and body out of the arguments (curl config on stdin)', async () => {
    const { run, calls } = fake([[/pullrequests/, JSON.stringify({ values: [pr] })]]);
    const found = await createBitbucketAdapter(run, remote, () => TOKEN).findPullRequest('/r', 'feat/x');
    expect(found).toMatchObject({ number: 5, state: 'open', head: 'feat/x', base: 'main', url: 'https://bitbucket.org/acme/api/pull-requests/5' });
    expect(calls[0].command).toBe('curl');
    expect(calls[0].args.join(' ')).not.toContain(TOKEN);
    expect(calls[0].input).toContain(`Authorization: Bearer ${TOKEN}`);
    expect(calls[0].input).toContain('get');
    expect(calls[0].input).toContain('source.branch.name = \\"feat/x\\"');
  });

  it('falls back to the newest closed pull request, then null', async () => {
    const { run, calls } = fake([[/state != /, JSON.stringify({ values: [{ ...pr, state: 'MERGED' }] })], [/state = |pullrequests/, JSON.stringify({ values: [] })]]);
    expect((await createBitbucketAdapter(run, remote, () => TOKEN).findPullRequest('/r', 'feat/x'))?.state).toBe('merged');
    expect(calls).toHaveLength(2);
    expect(await createBitbucketAdapter(fake([[/pullrequests/, JSON.stringify({ values: [] })]]).run, remote, () => TOKEN).findPullRequest('/r', 'feat/x')).toBeNull();
  });

  it('creates a pull request with a JSON body escaped for the config file', async () => {
    const { run, calls } = fake([[/POST/, JSON.stringify(pr)]]);
    await createBitbucketAdapter(run, remote, () => TOKEN).createPullRequest('/r', { title: 'Say "hi"', body: 'a\nb', head: 'feat/x', base: 'main', draft: true });
    const input = calls[0].input!;
    expect(input).toContain('request = "POST"');
    expect(input).toContain('data = "{\\"title\\":\\"Say \\\\\\"hi\\\\\\"\\"');
    expect(input.split('\n').filter(line => line.startsWith('data = '))).toHaveLength(1);
  });

  it('maps commit statuses to checks and says merge-when-ready is not possible', async () => {
    const { run } = fake([[/statuses/, JSON.stringify({ values: [{ key: 'b', name: 'Build', state: 'FAILED', url: 'https://ci/b' }, { key: 'l', name: 'Lint', state: 'SUCCESSFUL' }, { key: 't', name: 'Tests', state: 'INPROGRESS' }] })]]);
    const adapter = createBitbucketAdapter(run, remote, () => TOKEN);
    const checks = await adapter.getChecks('/r', { number: 5, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false });
    expect(checks.map(c => c.state)).toEqual(['failing', 'passing', 'pending']);
    expect(adapter.capabilities.autoMerge).toBe(false);
    await expect(adapter.enableAutoMerge('/r', { number: 5, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false })).rejects.toBeInstanceOf(GitHostError);
  });

  it('asks for a token when there is none and never echoes it in an error', async () => {
    const none = createBitbucketAdapter(fake([]).run, remote, () => undefined);
    expect(await none.availability('/r')).toMatchObject({ ok: false, reason: expect.stringContaining('BITBUCKET_ACCESS_TOKEN') });
    await expect(none.findPullRequest('/r', 'feat/x')).rejects.toBeInstanceOf(GitHostError);
    const failing = fake([[/pullrequests/, { code: 22, stderr: `curl: (22) The requested URL returned error: 401 for ${TOKEN}` }]]);
    await expect(createBitbucketAdapter(failing.run, remote, () => TOKEN).findPullRequest('/r', 'feat/x')).rejects.toThrow(/401/);
    await createBitbucketAdapter(failing.run, remote, () => TOKEN).findPullRequest('/r', 'feat/x').catch(error => expect(String(error.message)).not.toContain(TOKEN));
  });

  it('quotes backslashes, quotes and line breaks for curl', () => {
    expect(curlQuote('a"b\\c\nd')).toBe('"a\\"b\\\\c\\nd"');
  });
});

describe('gitHostAdapter', () => {
  const remote = { kind: 'gitea' as const, host: 'codeberg.org', owner: 'team', repo: 'app', webUrl: 'https://codeberg.org/team/app' };
  it('has an adapter for each supported host and none for the rest', () => {
    expect(gitHostAdapter('github')?.kind).toBe('github');
    expect(gitHostAdapter('gitlab')?.kind).toBe('gitlab');
    expect(gitHostAdapter('gitea', remote)?.kind).toBe('gitea');
    expect(gitHostAdapter('azure-devops', { ...remote, kind: 'azure-devops', owner: 'o/p' })?.kind).toBe('azure-devops');
    expect(gitHostAdapter('bitbucket-cloud', { ...remote, kind: 'bitbucket-cloud' })?.kind).toBe('bitbucket-cloud');
    expect(gitHostAdapter('bitbucket-server', remote)).toBeNull();
    expect(gitHostAdapter('unknown', remote)).toBeNull();
    expect(gitHostAdapter('gitea')).toBeNull();
  });
});
