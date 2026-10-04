import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `worktree` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function worktree(t) {
  const { S, api, evaluate, gitRun, home, idle, refused, shot, step, toggleSelector, waitFor } = t;
  // ---- A Git worktree per chat ------------------------------------------------------------------
  // The current project is not a Git repository: no toggle.
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.agentMode, 'build');
  assert.equal(S.state.worktree.available, false);
  assert.equal(await evaluate(`!!document.querySelector(${JSON.stringify(toggleSelector)})`), false, 'The Worktree toggle must be hidden without Git');

  S.repoProject = realpathSync(mkdtempSync(join(home, 'repo-')));
  gitRun(S.repoProject, 'init', '-q', '-b', 'main');
  writeFileSync(join(S.repoProject, 'README.md'), 'hello\n');
  writeFileSync(join(S.repoProject, '.gitignore'), '.env\n');
  writeFileSync(join(S.repoProject, '.env'), 'KEY=1\n');
  writeFileSync(join(S.repoProject, '.worktreeinclude'), '.env\n');
  gitRun(S.repoProject, 'add', 'README.md', '.gitignore', '.worktreeinclude');
  gitRun(S.repoProject, 'commit', '-q', '-m', 'first');

  await evaluate(`window.agentApi.newSession('build')`);
  await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(S.repoProject)})`);
  S.state = await evaluate('window.agentApi.getState()');
  S.worktreeChat = S.state.sessionName;
  assert.deepEqual(S.state.worktree, { available: true, enabled: false, branch: null, path: null }, 'The toggle is offered, and off by default');
  await waitFor(() => evaluate(`document.querySelector(${JSON.stringify(toggleSelector)})?.getAttribute('aria-checked') === 'false'`), 'The Worktree toggle did not appear');
  assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Start from an issue"]') && !!document.querySelector('button[aria-label="Race models"]')`), true, 'A Git folder offers Issue and Race next to the toggle');
  // The Race button opens the race dialog (the same one the palette opens).
  await evaluate(`document.querySelector('button[aria-label="Race models"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"]')`), 'The Race button did not open the dialog');
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(() => evaluate(`!document.querySelector('[role="dialog"]')`), 'The race dialog did not close');

  await evaluate(`document.querySelector(${JSON.stringify(toggleSelector)}).click()`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).worktree?.enabled, 'Turning the toggle on did not create a worktree');
  S.state = await evaluate('window.agentApi.getState()');
  S.worktreeDir = S.state.worktree.path;
  assert.equal(S.state.sessionName, S.worktreeChat, 'The same chat continues in the worktree');
  assert.equal(S.worktreeDir, join(S.repoProject, '.flexcrew', 'worktrees', S.worktreeChat));
  assert.equal(S.state.projectRoot, S.worktreeDir, 'The agent must work in the worktree');
  assert.equal(S.state.codeWorkspaceFolder, S.repoProject, 'The project folder shown stays the project');
  assert.equal(S.state.worktree.branch, `flexcrew/${S.worktreeChat}`);
  assert.equal(gitRun(S.worktreeDir, 'rev-parse', '--abbrev-ref', 'HEAD'), `flexcrew/${S.worktreeChat}`);
  assert.equal(readFileSync(join(S.worktreeDir, '.env'), 'utf8'), 'KEY=1\n', 'Ignored files named in .worktreeinclude are copied');
  await waitFor(() => evaluate(`document.querySelector(${JSON.stringify(toggleSelector)})?.getAttribute('aria-checked') === 'true'`), 'The toggle must show it is on');
  assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Race models"]')`), false, 'Issue and Race are offered only before the chat has a worktree');
  await shot('worktree-on');
  step('worktree: the toggle is hidden without Git, off by default, and turning it on moves the chat to its own branch');

  // The agent's edits and the user's commands happen in the worktree, not in the project folder.
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  S.script = [{ tool: 'write_file', args: { path: 'feature.txt', content: 'made in the worktree' } }, 'Wrote it.'];
  await evaluate(`window.agentApi.sendMessage('add a feature file')`);
  await idle();
  assert.equal(readFileSync(join(S.worktreeDir, 'feature.txt'), 'utf8'), 'made in the worktree');
  assert.equal(existsSync(join(S.repoProject, 'feature.txt')), false, 'The project folder must not be touched');
  assert.equal(gitRun(S.repoProject, 'status', '--porcelain'), '', 'The project must stay clean, with the worktree folder hidden from its status');
  // In a worktree the Changes pane measures against the commit the worktree started from.
  const worktreeChanges = await api('getSessionChanges');
  assert.equal(worktreeChanges.source, 'git');
  assert.match(worktreeChanges.base, /^commit [0-9a-f]{8}$/);
  assert.deepEqual(worktreeChanges.files.map(f => [f.path, f.status]), [['feature.txt', 'added']], 'Only the chat\'s own change is listed (ignored files are not)');
  const worktreeTab = await api('terminalRun', 'pwd');
  await waitFor(async () => (await api('terminalSnapshot')).output[worktreeTab.id]?.includes(S.worktreeDir), 'Commands must run in the worktree');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  assert.equal(await refused('enableWorktree'), null, 'Asking again for a chat that already has a worktree changes nothing');
  step('worktree: edits and commands happen in the worktree and leave the project folder clean');
}
