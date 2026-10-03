import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `timeline` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function timeline(t) {
  const { S, api, evaluate, openChat, step, waitFor } = t;
  // ---- Timeline: turns, what each changed, and fork from a turn ---------------------------------
  await openChat(S.keptChat);
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  S.reply = 'ok';
  S.script = [{ tool: 'write_file', args: { path: 'tl.txt', content: 'one' } }, 'Wrote one.'];
  await evaluate(`window.agentApi.sendMessage('write one')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The first timeline turn did not end');
  S.script = [{ tool: 'write_file', args: { path: 'tl.txt', content: 'two' } }, 'Wrote two.'];
  await evaluate(`window.agentApi.sendMessage('write two')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The second timeline turn did not end');
  const sourceState = await evaluate('window.agentApi.getState()');
  S.sourceDir = sourceState.worktree.path;
  assert.equal(readFileSync(join(S.sourceDir, 'tl.txt'), 'utf8').trim(), 'two');
  const timelineView = await api('timelineView');
  assert.equal(timelineView.forkProblem, undefined);
  const turnOne = timelineView.turns.find(turn => turn.title === 'write one');
  const turnTwo = timelineView.turns.find(turn => turn.title === 'write two');
  assert.deepEqual([turnOne.files, turnTwo.files], [['tl.txt'], ['tl.txt']], 'Each turn lists the file it changed');
  const firstChange = (await api('timelineChanges', turnOne.index))[0];
  assert.equal(firstChange.status, 'added');
  assert.equal(firstChange.after.trim(), 'one', 'A turn is shown up to its own last edit, not the present');
  assert.equal((await api('timelineChanges', turnTwo.index))[0].before.trim(), 'one');
  S.forked = await api('forkFromTurn', turnOne.index);
  const forkState = await evaluate('window.agentApi.getState()');
  assert.equal(forkState.sessionName, S.forked.sessionName, 'The fork opens');
  assert.notEqual(S.forked.sessionName, S.keptChat);
  assert.equal(forkState.worktree.enabled, true, 'The fork has its own worktree');
  assert.notEqual(forkState.worktree.path, S.sourceDir);
  assert.equal(readFileSync(join(forkState.worktree.path, 'tl.txt'), 'utf8').trim(), 'one', 'The fork holds the files as they were after that turn');
  assert.equal(readFileSync(join(S.sourceDir, 'tl.txt'), 'utf8').trim(), 'two', 'The original chat is untouched');
  const userTurns = state => state.messages.filter(message => message.role === 'user').map(message => message.content);
  assert.ok(userTurns(forkState).includes('write one') && !userTurns(forkState).includes('write two'), 'The fork has the conversation up to that turn');
  await openChat(S.keptChat);
  assert.ok(userTurns(await evaluate('window.agentApi.getState()')).includes('write two'), 'The original conversation is intact');
  // Restore files to here: the files go back, the conversation stays, and what was replaced is saved first.
  const restored = await api('restoreFilesToTurn', turnOne.index);
  assert.equal(restored.restored, 1);
  assert.equal(readFileSync(join(S.sourceDir, 'tl.txt'), 'utf8').trim(), 'one', 'The file is back as it was after that turn');
  assert.equal(readFileSync(join(restored.backup, 'tl.txt'), 'utf8').trim(), 'two', 'What was replaced is saved');
  assert.ok(userTurns(await evaluate('window.agentApi.getState()')).includes('write two'), 'The conversation is not rewritten');
  writeFileSync(join(S.sourceDir, 'tl.txt'), 'two');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  step('timeline: turns list their files, a turn shows its own diff, and a fork gets that turn\'s files and history in a new worktree');
}
