import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The `schedules` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function schedules(t) {
  const { S, api, evaluate, gitRun, step, userPrompts, waitFor } = t;
  // ---- Triggered runs: a schedule that works in its own worktree --------------------------------
  const schedInput = { name: 'Nightly tidy', prompt: 'tidy up', frequency: 'manual', workDir: S.repoProject, permissionMode: 'act' };
  assert.ok(await evaluate(`window.agentApi.saveSchedule(${JSON.stringify({ ...schedInput, automation: { draftPullRequest: true } })}).then(() => false, e => /worktree/.test(e.message))`), 'A draft pull request without a worktree must be refused');
  assert.equal((await evaluate('window.agentApi.getState()')).schedules.some(task => task.name === 'Nightly tidy'), false, 'A refused schedule must not be saved');
  const withSchedule = await api('saveSchedule', { ...schedInput, automation: { worktree: true, maxMinutes: 5 } });
  const tidy = withSchedule.schedules.find(task => task.name === 'Nightly tidy');
  assert.deepEqual(await api('scheduleAutomation', tidy.id), { trigger: { kind: 'time' }, worktree: true, draftPullRequest: false, maxMinutes: 5 });
  const chatBeforeRun = (await evaluate('window.agentApi.getState()')).sessionName;
  const worktreesBefore = new Set(readdirSync(join(S.repoProject, '.flexcrew', 'worktrees')));
  S.script = [{ tool: 'write_file', args: { path: 'sched.txt', content: 'by schedule' } }, 'Tidied.'];
  await api('runSchedule', tidy.id);
  await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(tidy.id)})`))[0]?.status === 'success', 'The scheduled run did not finish', 40000);
  const runWorktree = readdirSync(join(S.repoProject, '.flexcrew', 'worktrees')).find(name => !worktreesBefore.has(name) && !name.endsWith('.json'));
  assert.ok(runWorktree, 'The run must get its own worktree');
  assert.equal(readFileSync(join(S.repoProject, '.flexcrew', 'worktrees', runWorktree, 'sched.txt'), 'utf8').trim(), 'by schedule', 'The run works in its worktree');
  assert.equal(existsSync(join(S.repoProject, 'sched.txt')), false, 'The project folder is not touched');
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the run');
  assert.equal(await api('pollScheduleTriggers'), 0, 'A time schedule is not started by the event poll');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  step('schedule: a run in its own worktree works on its own branch, leaves the project folder alone, and invalid options are refused');

  // ---- The draft pull request and the event triggers, through the real git and the real process runner.
  // A fake `gh` first on PATH answers like the GitHub CLI and records what it is asked; the push goes into a
  // local bare repository (pushInsteadOf), so Git itself really pushes. Nothing reaches GitHub.
  const hostDir = realpathSync(mkdtempSync(join(tmpdir(), 'trigger-host-')));
  const bareRemote = join(hostDir, 'remote.git');
  const ghCalls = join(hostDir, 'gh.log');
  const prFlag = join(hostDir, 'pr-exists');
  writeFileSync(join(hostDir, 'checks.json'), '[{"bucket":"pass","link":"https://ci.example.com/ok","name":"Build","workflow":"Tests"}]');
  writeFileSync(join(hostDir, 'issues.json'), '[]');
  writeFileSync(join(hostDir, 'gh'), `#!/bin/sh
echo "$*" >> '${ghCalls}'
case "$1 $2" in
  "auth status") exit 0 ;;
  "pr view") [ -f '${prFlag}' ] || { echo 'no pull requests found' >&2; exit 1; }
    echo '{"autoMergeRequest":null,"baseRefName":"main","headRefName":"watched","isDraft":true,"number":31,"state":"OPEN","title":"Watched","url":"https://github.com/o/r/pull/31"}' ;;
  "pr create") cat > '${join(hostDir, 'body.txt')}'; touch '${prFlag}'; echo 'https://github.com/o/r/pull/31' ;;
  "pr checks") cat '${join(hostDir, 'checks.json')}'; exit 1 ;;
  "run view") echo "log: semgrep found a hardcoded secret" ;;
  "issue list") cat '${join(hostDir, 'issues.json')}' ;;
  "issue view") echo '{"number":9,"title":"Login page crashes","body":"It crashes on submit when the password is empty.","url":"https://github.com/o/r/issues/9"}' ;;
  *) echo "unexpected: $*" >&2; exit 2 ;;
esac
`, { mode: 0o755 });
  const trigOriginalPath = process.env.PATH;
  process.env.PATH = `${hostDir}:${trigOriginalPath}`;
  try {
    gitRun(hostDir, 'init', '-q', '--bare', '-b', 'main', bareRemote);
    gitRun(S.repoProject, 'config', 'user.name', 'T');
    gitRun(S.repoProject, 'config', 'user.email', 't@example.com');
    const baseBranch = gitRun(S.repoProject, 'branch', '--show-current');
    assert.equal(baseBranch, 'main');
    gitRun(S.repoProject, 'remote', 'add', 'origin', 'git@github.com:o/r.git');
    gitRun(S.repoProject, 'config', `url.${bareRemote}.pushInsteadOf`, 'git@github.com:o/r.git');
    gitRun(S.repoProject, 'push', '-q', 'origin', 'main');
    gitRun(S.repoProject, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');

    // A run that commits opens a draft pull request: the branch is pushed for real, gh is asked for a draft, never to merge.
    const prInput = { name: 'Open a draft', prompt: 'fix and commit', frequency: 'manual', workDir: S.repoProject, permissionMode: 'act' };
    const prTask = (await api('saveSchedule', { ...prInput, automation: { worktree: true, draftPullRequest: true, maxMinutes: 5 } })).schedules.find(task => task.name === 'Open a draft');
    S.script = [{ tool: 'write_file', args: { path: 'drafted.txt', content: 'by a triggered run' } }, { tool: 'run_shell', args: { command: 'git add -A && git commit -q -m "Fix by schedule"' } }, 'Committed.'];
    await api('runSchedule', prTask.id);
    await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(prTask.id)})`))[0]?.status === 'success', 'The draft pull request run did not finish', 60000);
    await waitFor(() => existsSync(prFlag), 'The run did not ask for a pull request', 20000);
    const prBranches = gitRun(bareRemote, 'branch', '--list', 'flexcrew/*');
    assert.ok(prBranches.includes('flexcrew/'), `The run's branch must have been pushed to the remote: ${JSON.stringify(prBranches)}`);
    const prLog = readFileSync(ghCalls, 'utf8');
    assert.match(prLog, /pr create --title Open a draft --body-file - --base main --head flexcrew\/\S+ --draft/, 'gh is asked for a DRAFT pull request');
    assert.ok(!/merge|--auto|--admin/.test(prLog), 'A triggered run never merges or turns on auto-merge');
    assert.match(readFileSync(join(hostDir, 'body.txt'), 'utf8'), /Opened by the FlexCrew schedule "Open a draft"/);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the run');
    // Its pull request is still open, so the same schedule does not start again over it.
    rmSync(prFlag, { force: true });

    // A failed check on the watched branch starts one run with the failure text fenced as untrusted; the same failure never starts a second.
    const watched = (await api('saveSchedule', { name: 'Fix failing checks', prompt: 'fix the failing check', frequency: 'manual', enabled: true, workDir: S.repoProject, permissionMode: 'act', automation: { trigger: { kind: 'failed-check', branch: 'watched' }, worktree: true, maxMinutes: 5 } })).schedules.find(task => task.name === 'Fix failing checks');
    writeFileSync(prFlag, '');
    // The poll waits for a quiet moment (a run that just finished may still be wrapping up), so the first
    // look is repeated until the host was really asked; it never starts anything.
    await waitFor(async () => { assert.equal(await api('pollScheduleTriggers'), 0, 'Passing checks start nothing (and this first look only records what exists)'); return /pr view watched/.test(readFileSync(ghCalls, 'utf8')); }, 'The first look did not reach the host', 30000);
    writeFileSync(join(hostDir, 'checks.json'), '[{"bucket":"fail","link":"https://github.com/o/r/actions/runs/777/job/888","name":"Semgrep","workflow":"Security Scan"}]');
    userPrompts.length = 0;
    S.script = ['Looked at the failure.'];
    await waitFor(async () => (await api('pollScheduleTriggers')) === 1, 'A failed check starts one run', 30000);
    await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(watched.id)})`))[0]?.status === 'success', 'The failed-check run did not finish', 60000);
    const failurePrompt = userPrompts.find(text => text.includes('Semgrep'));
    assert.ok(failurePrompt, 'The run was told which check failed');
    assert.ok(failurePrompt.includes('semgrep found a hardcoded secret'), 'It got the failing job\'s log');
    assert.match(failurePrompt, /Do not push and do not merge/i, 'It was told not to push or merge');
    assert.ok(/untrusted|<<<|EXTERNAL|data/i.test(failurePrompt), 'The host text is fenced as untrusted');
    assert.match(readFileSync(ghCalls, 'utf8'), /run view 777 --log-failed --job 888/);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the failed-check run');
    assert.equal(await api('pollScheduleTriggers'), 0, 'The same failure does not start a second run');
    await api('deleteSchedule', watched.id);

    // A new issue with the label starts one run; the issues that were there on the first look never do.
    writeFileSync(join(hostDir, 'issues.json'), '[{"number":4,"title":"Old bug","url":"https://github.com/o/r/issues/4"}]');
    const labelled = (await api('saveSchedule', { name: 'Triage bugs', prompt: 'triage the issue', frequency: 'manual', enabled: true, workDir: S.repoProject, permissionMode: 'act', automation: { trigger: { kind: 'issue-label', label: 'bug' }, worktree: true, maxMinutes: 5 } })).schedules.find(task => task.name === 'Triage bugs');
    await waitFor(async () => { assert.equal(await api('pollScheduleTriggers'), 0, 'The first look only records the issues that exist'); return /issue list .*--label bug/.test(readFileSync(ghCalls, 'utf8')); }, 'The first issue look did not reach the host', 30000);
    writeFileSync(join(hostDir, 'issues.json'), '[{"number":4,"title":"Old bug","url":"https://github.com/o/r/issues/4"},{"number":9,"title":"Login page crashes","url":"https://github.com/o/r/issues/9"}]');
    userPrompts.length = 0;
    S.script = ['Triaged.'];
    // A poll that finds the host still busy starts nothing and changes nothing, so asking again is safe.
    await waitFor(async () => (await api('pollScheduleTriggers')) === 1, 'A new labelled issue starts one run', 30000);
    await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(labelled.id)})`))[0]?.status === 'success', 'The issue run did not finish', 60000);
    assert.ok(userPrompts.some(text => text.includes('Login page crashes') && text.includes('crashes on submit')), 'The run was told about the new issue and its text');
    assert.match(readFileSync(ghCalls, 'utf8'), /issue view 9 --json number,title,body,url/);
    assert.ok(!userPrompts.some(text => text.includes('Old bug')), 'An issue that was already there is not the trigger');
    assert.match(readFileSync(ghCalls, 'utf8'), /issue list --state open --limit 30 --json number,title,url --label bug/);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the issue run');
    assert.equal(await api('pollScheduleTriggers'), 0, 'The same issue does not start a second run');
    await api('deleteSchedule', labelled.id);
    await api('deleteSchedule', prTask.id);
  } finally {
    process.env.PATH = trigOriginalPath;
    gitRun(S.repoProject, 'remote', 'remove', 'origin');
  }
  step('schedule: a run that commits pushes its branch and opens a draft pull request (never a merge), a failed check and a new labelled issue each start exactly one run (real git and process runner, fake host CLI)');
}
