import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeConnection } from '../../../src/services/remote/connection.js';
import { createRemoteCliRunner } from '../../../src/services/git/adapters/remoteCli.js';
import { createPullRequest, pullRequestStatus, type PullRequestDeps } from '../../../src/services/git/pullRequestService.js';
import { gitHostAdapter } from '../../../src/services/git/runtime.js';

const posix = process.platform !== 'win32';
const connection = normalizeConnection({ kind: 'ssh', name: 'Fake', host: 'fake.example.com', user: 'me' }, () => 'conn-00000001');

/**
 * A fake `ssh` runs the remote command with a local shell; a fake `gh` stands in for the program
 * installed on the machine and records what it was asked. The real command lines are exercised.
 */
let shimDir: string;
let repo: string;
let originalPath: string | undefined;
let ghLog: string;

beforeEach(() => {
  originalPath = process.env.PATH;
  shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-remote-cli-'));
  ghLog = path.join(shimDir, 'gh.log');
  fs.writeFileSync(path.join(shimDir, 'ssh'), '#!/bin/sh\nwhile [ "$1" != "--" ]; do shift; done\nshift\nshift\nexec sh -c "$1"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(shimDir, 'gh'), `#!/bin/sh
echo "$*" >> '${ghLog}'
case "$1 $2" in
  "auth status") exit 0 ;;
  "pr view") [ -f '${path.join(shimDir, 'exists')}' ] || { echo 'no pull requests found for branch' >&2; exit 1; }; echo '{"number":7,"url":"https://github.com/a/b/pull/7","title":"Add it","state":"OPEN","isDraft":false,"headRefName":"feat/x","baseRefName":"main","autoMergeRequest":null}' ;;
  "pr checks") echo '[{"name":"build","bucket":"fail","link":"https://ci/1"}]' ;;
  "pr create") cat > '${path.join(shimDir, 'gh.stdin')}'; touch '${path.join(shimDir, 'exists')}'; echo 'https://github.com/a/b/pull/8' ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
  process.env.PATH = `${shimDir}:${originalPath}`;
  repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'remote-repo-')));
  const git = (...args: string[]) => spawnSync('git', args, { cwd: repo, env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
  git('init', '-q', '-b', 'feat/x');
  git('remote', 'add', 'origin', 'git@github.com:a/b.git');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'x');
  git('add', '.');
  git('commit', '-q', '-m', 'Add it');
});
afterEach(() => {
  process.env.PATH = originalPath;
  fs.rmSync(shimDir, { recursive: true, force: true });
  fs.rmSync(repo, { recursive: true, force: true });
});

describe.runIf(posix)('pull requests for a chat on a remote machine', () => {
  const run = createRemoteCliRunner(connection);
  const deps: PullRequestDeps = { run, adapter: (kind, remote) => gitHostAdapter(kind, remote, run) };

  it('runs git and the host CLI on the machine, in the chat\'s folder', async () => {
    fs.writeFileSync(path.join(shimDir, 'exists'), '');
    const status = await pullRequestStatus(repo, deps);
    expect(status).toMatchObject({ mode: 'api', hostKind: 'github', branch: 'feat/x', pullRequest: { number: 7, state: 'open' } });
    expect(status.checks).toMatchObject({ state: 'failing', total: 1 });
    expect(fs.readFileSync(ghLog, 'utf8')).toContain('pr view feat/x');
  });

  it('reports a program that is not installed there as missing', async () => {
    const result = await run('tea', ['--version'], { cwd: repo });
    expect(result).toMatchObject({ code: 127, missing: true });
    expect(await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo })).toMatchObject({ code: 0, stdout: 'feat/x\n' });
  });

  it('passes arguments and standard input through as data, never to a shell', async () => {
    const result = await run('git', ['log', '-1', '--format=%s', '--', '$(touch pwned); `touch pwned2`'], { cwd: repo });
    expect(result.code).toBe(0);
    expect(fs.existsSync(path.join(repo, 'pwned'))).toBe(false);
    expect(fs.existsSync('pwned2')).toBe(false);
    const created = await createPullRequest(repo, { title: 'Say "hi"', body: 'line1\nline2 $HOME', draft: true }, { ...deps, run: async (command, args, options) => (command === 'git' && args[0] === 'push' ? { code: 0, stdout: '', stderr: '' } : run(command, args, options)) });
    expect(created.status).toBe('created');
    expect(fs.readFileSync(ghLog, 'utf8')).toMatch(/pr create --title Say "hi" --body-file - --base main --head feat\/x --draft/);
    // The description reached the machine on standard input, not in a command line.
    expect(fs.readFileSync(path.join(shimDir, 'gh.stdin'), 'utf8')).toBe('line1\nline2 $HOME');
  });

  it('refuses a program that is not part of the workflow, and says so when the machine is unreachable', async () => {
    await expect(run('rm', ['-rf', '/'], { cwd: repo })).rejects.toThrow(/cannot be run/);
    fs.writeFileSync(path.join(shimDir, 'ssh'), '#!/bin/sh\necho "ssh: Could not resolve hostname fake" >&2\nexit 255\n', { mode: 0o755 });
    const down = await run('git', ['status'], { cwd: repo });
    expect(down.missing).not.toBe(true);
    expect(down.code).toBe(255);
    expect(down.stderr).toContain('Could not resolve');
  });
});
