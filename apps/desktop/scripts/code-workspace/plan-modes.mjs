import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

/**
 * The `plan-modes` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function planModes(t) {
  const { S, clickButton, evaluate, modeOf, planned, shot, step, toolResults, waitFor } = t;
  // ---- Plan and Accept-edits modes --------------------------------------------------------------
  // (planned: see the shared paths above)

  // The composer menu offers the four modes.
  await evaluate(`document.querySelector('button[title="Ask before acting"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="menu"][aria-label="Permission mode"]')`), 'The mode menu did not open');
  const menu = await evaluate(`document.querySelector('[role="menu"][aria-label="Permission mode"]').innerText`);
  for (const title of ['Ask before acting', 'Accept edits', 'Plan first', 'Act without asking']) assert.ok(menu.includes(title), `Mode menu is missing "${title}"`);
  await clickButton('Plan first');
  await waitFor(async () => (await modeOf()) === 'plan', 'Choosing Plan first did not switch the mode');
  await shot('plan-mode');
  step('modes: the composer menu lists Ask, Accept edits, Plan and Act; choosing Plan switches the chat');

  // In Plan mode a write is blocked without asking; the plan is shown; "Keep planning" changes nothing.
  toolResults.length = 0;
  S.script = [
    { tool: 'write_file', args: { path: 'planned.txt', content: 'too early' } },
    { tool: 'present_plan', args: { plan: '## Plan\n\n1. Create `planned.txt`\n2. Check it' } },
    'I will wait for your decision.',
  ];
  void evaluate(`window.agentApi.sendMessage('add the file')`);
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Details"]')`), 'The plan was not shown for approval');
  assert.ok(toolResults.some(r => r.includes('Plan mode is on')), 'The agent must be told why the write was blocked');
  assert.equal(existsSync(planned), false, 'Plan mode must not write files');
  // The plan question is part of the conversation, like a message, not a popup over it.
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'The plan must not open a dialog');
  const card = await evaluate(`document.querySelector('main [data-testid="inline-question"]').innerText`);
  assert.ok(card.includes('Create planned.txt') && card.includes('Approve this plan?'), 'The chat must show the plan and the question');
  await shot('plan-approval');
  await clickButton('Keep planning');
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end after Keep planning');
  assert.equal(await modeOf(), 'plan', 'Keep planning must stay in Plan mode');
  assert.ok(toolResults.some(r => r.includes('[PLAN NOT APPROVED]')));
  assert.equal(existsSync(planned), false);
  step('Plan mode: a write is blocked without a prompt, the plan is shown, and Keep planning changes nothing');

  // Approving switches to Accept edits and the same write then goes through without a prompt.
  toolResults.length = 0;
  S.script = [
    { tool: 'present_plan', args: { plan: '## Plan\n\n1. Create `planned.txt`' } },
    { tool: 'write_file', args: { path: 'planned.txt', content: 'written after approval' } },
    'Done.',
  ];
  void evaluate(`window.agentApi.sendMessage('ok go')`);
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Details"]')`), 'The plan was not shown again');
  await clickButton('Approve, and accept file edits');
  await waitFor(() => existsSync(planned), 'The approved plan did not write the file');
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
  assert.equal(readFileSync(planned, 'utf8'), 'written after approval');
  assert.equal(await modeOf(), 'accept-edits', 'Approving must leave Plan mode');
  assert.ok(toolResults.some(r => r.includes('[PLAN APPROVED]')));
  assert.equal(await evaluate(`!!document.querySelector('button[title="Accept edits"]')`), true, 'The composer must show the new mode');
  step('Plan mode: approving switches to Accept edits and the edit is applied without another prompt');

  // Accept edits still asks before a command.
  S.script = [{ tool: 'run_shell', args: { command: 'echo should-ask' } }, 'Stopped.'];
  void evaluate(`window.agentApi.sendMessage('run it')`);
  await waitFor(() => evaluate(`document.body.innerText.includes('should-ask')`), 'Accept edits must still ask before a command');
  await clickButton('Deny');
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end after Deny');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  assert.equal(await evaluate(`window.agentApi.setPermissionMode('root').then(s => s.permissionMode)`), 'ask', 'An unknown mode must fall back to Ask');
  step('Accept edits: commands still ask; an unknown mode from the renderer becomes Ask');
}
