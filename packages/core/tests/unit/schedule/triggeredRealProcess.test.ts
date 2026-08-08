import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGhAdapter } from '../../../src/services/git/adapters/ghAdapter.js';
import { gitHostAdapter, nodeCliRunner } from '../../../src/services/git/runtime.js';
import type { PullRequestDeps } from '../../../src/services/git/pullRequestService.js';
import type { CliRunner } from '../../../src/services/git/pullRequests.js';
import { observeTrigger, openDraftPullRequest, pullRequestIsOpen } from '../../../src/services/schedule/automation.js';

const hasGit = spawnSync('git', ['--version']).status === 0;
const posix = process.platform !== 'win32';
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
};

/**
 * The real process path of triggered runs: real `git` (a real push into a local bare repository that
 * stands in for the host's remote) and the real `nodeCliRunner`, with a fake `gh` first on PATH that
 * records how it was called and answers in the shapes the real GitHub CLI printed when this was
 * recorded (`gh pr view --json`, `gh pr checks --json`, `gh issue list --json`).
 */
let shimDir: string;
let work: string;
let bare: string;
let originalPath: string | undefined;
let ghLog: string;

beforeEach(() => {
  originalPath = process.env.PATH;
  shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-gh-'));
  ghLog = path.join(shimDir, 'gh.log');
  const exists = path.join(shimDir, 'pr-exists');
  fs.writeFileSync(path.join(shimDir, 'gh'), `#!/bin/sh
echo "$*" >> '${ghLog}'
case "$1 $2" in
  "auth status") exit 0 ;;
  "pr view") [ -f '${exists}' ] || { echo 'no pull requests found for branch "feat/nightly"' >&2; exit 1; }
    echo '{"autoMergeRequest":null,"baseRefName":"main","headRefName":"feat/nightly","isDraft":true,"number":9,"state":"OPEN","title":"Nightly fix","url":"https://github.com/a/b/pull/9"}' ;;
  "pr create") cat > '${path.join(shimDir, 'body.txt')}'; touch '${exists}'; echo 'https://github.com/a/b/pull/9' ;;
  "pr checks") echo '[{"bucket":"pass","link":"https://dash.example.com/pages/1","name":"Cloudflare Pages","workflow":""},{"bucket":"fail","link":"https://github.com/a/b/actions/runs/111/job/222","name":"Semgrep","workflow":"Security Scan"}]'; exit 1 ;;
  "run view") echo "step failed: semgrep found 2 issues" ;;
  "issue list") echo '[{"number":5,"title":"Login is slow","url":"https://github.com/a/b/issues/5"}]' ;;
  *) echo "unexpected: $*" >&2; exit 2 ;;
esac
`, { mode: 0o755 });
  process.env.PATH = `${shimDir}:${originalPath}`;
  bare = path.join(shimDir, 'remote.git');
  work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'trigger-work-')));
  git(shimDir, 'init', '-q', '--bare', '-b', 'main', bare);
  git(work, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(work, 'a.txt'), 'one\n');
  git(work, 'add', '.');
  git(work, 'commit', '-q', '-m', 'first');
  // The remote reads as GitHub; Git itself pushes into the local bare repository.
  git(work, 'remote', 'add', 'origin', 'git@github.com:a/b.git');
  // pushInsteadOf: `git remote get-url` still answers with the GitHub address.
  git(work, 'config', `url.${bare}.pushInsteadOf`, 'git@github.com:a/b.git');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  git(work, 'checkout', '-q', '-b', 'feat/nightly');
  fs.writeFileSync(path.join(work, 'a.txt'), 'two\n');
  git(work, 'commit', '-qam', 'Nightly change');
});
afterEach(() => {
  process.env.PATH = originalPath;
  fs.rmSync(shimDir, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
});

const deps: PullRequestDeps = { run: nodeCliRunner, adapter: (kind, remote) => gitHostAdapter(kind, remote) };

describe.runIf(hasGit && posix)('triggered runs through real processes', () => {
  it('pushes the branch for real and opens a draft pull request, never merging or enabling auto-merge', async () => {
    const line = await openDraftPullRequest(work, { name: 'Nightly fix' }, deps);
    expect(line).toBe('Draft pull request: https://github.com/a/b/pull/9');
    // The branch really arrived at the remote.
    expect(git(bare, 'branch', '--list', 'feat/nightly')).toContain('feat/nightly');
    expect(git(bare, 'log', '-1', '--format=%s', 'feat/nightly')).toBe('Nightly change');
    const calls = fs.readFileSync(ghLog, 'utf8');
    expect(calls).toMatch(/pr create --title Nightly fix --body-file - --base main --head feat\/nightly --draft/);
    expect(calls).not.toMatch(/merge|--auto|--admin/);
    // The description reached gh on stdin, naming the schedule and asking for review.
    expect(fs.readFileSync(path.join(shimDir, 'body.txt'), 'utf8')).toBe('Opened by the FlexCrew schedule "Nightly fix". Review before merging.');
  });

  it('does not open a second pull request, and says so when the branch has nothing new', async () => {
    await openDraftPullRequest(work, { name: 'Nightly fix' }, deps);
    const again = await openDraftPullRequest(work, { name: 'Nightly fix' }, deps);
    expect(again).toMatch(/Draft pull request: https:\/\/github.com\/a\/b\/pull\/9|already/i);
    expect((fs.readFileSync(ghLog, 'utf8').match(/pr create/g) ?? []).length).toBe(1);
    expect(await pullRequestIsOpen(work, 'feat/nightly', deps)).toBe(true);
    git(work, 'checkout', '-q', 'main');
    git(work, 'checkout', '-q', '-b', 'feat/empty');
    expect(await openDraftPullRequest(work, { name: 'Nothing' }, deps)).toContain('No pull request was opened');
  });

  it('a failed check fires with the job log; an issue with the label is listed', async () => {
    fs.writeFileSync(path.join(shimDir, 'pr-exists'), '');
    const failed = await observeTrigger(work, { kind: 'failed-check', branch: 'feat/nightly' }, deps);
    expect(failed).toEqual({ kind: 'failed-check', pullRequestUrl: 'https://github.com/a/b/pull/9', failing: [{ id: 'https://github.com/a/b/actions/runs/111/job/222', name: 'Security Scan / Semgrep', log: 'step failed: semgrep found 2 issues\n' }] });
    expect(fs.readFileSync(ghLog, 'utf8')).toContain('run view 111 --log-failed --job 222');
    expect(await observeTrigger(work, { kind: 'issue-label', label: 'bug' }, deps)).toEqual({ kind: 'issue-label', issues: [{ number: 5, title: 'Login is slow', url: 'https://github.com/a/b/issues/5' }] });
    expect(fs.readFileSync(ghLog, 'utf8')).toContain('issue list --state open --limit 30 --json number,title,url --label bug');
  });

  it('reads the shape real GitHub printed for checks, including a check without a workflow', async () => {
    const recorded = '[{"bucket":"pass","link":"https://dash.cloudflare.com/pages/view/x","name":"Cloudflare Pages","workflow":""},{"bucket":"pass","link":"https://github.com/o/r/actions/runs/1/job/2","name":"Build and test","workflow":"Tests"},{"bucket":"fail","link":"https://github.com/o/r/actions/runs/1/job/3","name":"Semgrep","workflow":"Security Scan"},{"bucket":"pending","link":"","name":"Deploy","workflow":"Release"},{"bucket":"skipping","link":"","name":"Optional","workflow":""}]';
    const run: CliRunner = async () => ({ code: 1, stdout: recorded, stderr: '' });
    const checks = await createGhAdapter(run).getChecks('/r', { number: 1, url: '', title: '', state: 'open', draft: false, head: 'h', base: 'b', autoMerge: false });
    expect(checks.map(check => [check.name, check.state])).toEqual([['Cloudflare Pages', 'passing'], ['Tests / Build and test', 'passing'], ['Security Scan / Semgrep', 'failing'], ['Release / Deploy', 'pending'], ['Optional', 'skipped']]);
  });
});
