import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `specialist-worktree` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * A coding specialist started with its own worktree really writes a file. The file must end up
 * committed on the specialist's branch, and the chat's folder and branch must be untouched.
 */
export default async function specialistWorktree(t) {
  const { S, api, evaluate, gitRun, idle, openChat, step, toolResults, userPrompts } = t;
  const cameFrom = (await evaluate('window.agentApi.getState()')).sessionName;
  const modeBefore = (await evaluate('window.agentApi.getState()')).permissionMode ?? 'ask';
  await evaluate(`window.agentApi.newSession('build')`);
  await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(S.repoProject)})`);
  const chat = (await evaluate('window.agentApi.getState()')).sessionName;
  // Act mode, so the specialist's edit needs no click; it inherits the chat's mode.
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  const headBefore = gitRun(S.repoProject, 'rev-parse', 'HEAD');
  const statusBefore = gitRun(S.repoProject, 'status', '--porcelain');
  try {
    S.specialistScript = [{ tool: 'write_file', args: { path: 'from-specialist.txt', content: 'written in my own worktree' } }, 'I added from-specialist.txt.'];
    S.script = [
      { tool: 'spawn_subagent', args: { role: 'coding', label: 'Add a file', task: 'Add from-specialist.txt.', isolation: 'worktree' } },
      'The specialist left its work on a branch.',
    ];
    const before = toolResults.length;
    await evaluate(`window.agentApi.sendMessage('have a specialist add a file in its own worktree')`);
    await idle();
    const report = toolResults.slice(before).find(result => result.includes('[WORKTREE]'));
    assert.ok(report, `The agent must be told about the specialist's worktree: ${toolResults.slice(before).join('\n').slice(0, 600)}`);
    assert.ok(report.includes('Nothing was merged and your folder is unchanged.'), 'The report must say nothing was merged');
    const branch = /Branch: (\S+) \(1 commit\)/.exec(report)?.[1];
    assert.ok(branch?.startsWith('flexcrew/add-a-file-'), `The work must be on a branch named after the task: ${report}`);
    assert.ok(report.includes('Files changed: from-specialist.txt'), 'The report must list the changed file');
    // The specialist was told where it works.
    assert.ok(userPrompts.some(prompt => prompt.includes('You work in your own copy of the repository') && prompt.includes(branch)), 'The specialist must be told about its worktree');

    // The file is committed on that branch, and the chat's folder and branch did not move.
    assert.equal(gitRun(S.repoProject, 'show', `${branch}:from-specialist.txt`), 'written in my own worktree');
    assert.equal(existsSync(join(S.repoProject, 'from-specialist.txt')), false, 'The file must not appear in the chat\'s folder');
    assert.equal(gitRun(S.repoProject, 'rev-parse', 'HEAD'), headBefore, 'The chat\'s branch must not move');
    assert.equal(gitRun(S.repoProject, 'status', '--porcelain'), statusBefore, 'The chat\'s folder must show no new change');

    // ---- The branch is listed for cleanup; removing it asks first because it holds work -----------
    const listed = await api('specialistBranches', chat);
    assert.deepEqual(listed.map(item => [item.branch, item.work.unpushed.length]), [[branch, 1]], 'The specialist\'s branch must be listed with the work it holds');
    assert.ok(await evaluate(`window.agentApi.specialistBranches('code-some-other-chat').then(() => false, () => true)`), 'Another chat\'s branches must not be readable');
    const asked = await api('removeSpecialistBranch', chat, listed[0].id);
    assert.equal(asked.status, 'needs-confirmation', 'A branch that holds work must not be removed without confirmation');
    assert.ok(asked.lines.join('\n').includes('1 commit'), 'The confirmation must say what would be lost');
    assert.equal(gitRun(S.repoProject, 'branch', '--list', branch).includes(branch), true, 'Nothing is removed before confirmation');
    assert.deepEqual(await api('removeSpecialistBranch', chat, listed[0].id, asked.work), { status: 'removed' });
    assert.equal(gitRun(S.repoProject, 'branch', '--list', branch), '', 'The confirmed removal must delete the branch');
    assert.deepEqual(await api('specialistBranches', chat), [], 'The list must be empty afterwards');

    // A read-only specialist is refused a worktree, and nothing is created for it.
    const worktreesBefore = gitRun(S.repoProject, 'worktree', 'list');
    S.script = [{ tool: 'spawn_subagent', args: { role: 'review', task: 'Audit.', isolation: 'worktree' } }, 'Refused.'];
    await evaluate(`window.agentApi.sendMessage('review it in a worktree')`);
    await idle();
    assert.ok(toolResults.at(-1).startsWith('[ERROR] Only a coding specialist can work in its own worktree'), 'A read-only specialist must be refused a worktree');
    assert.equal(gitRun(S.repoProject, 'worktree', 'list'), worktreesBefore, 'A refused specialist must leave no worktree behind');
  } finally {
    // Leave the mode and the open chat as they were found; later groups count this project's chats.
    S.script = [];
    S.specialistScript = [];
    await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
    if (cameFrom) await openChat(cameFrom);
    await api('deleteSession', chat);
  }
  step('specialist branches: listed with the work they hold; removal asks first and deletes only after that work is confirmed');
  step('specialist worktree: a coding specialist writes in its own worktree, its work is committed on its own branch and reported, nothing is merged, and a read-only specialist is refused one');
}
