import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `auto-mode` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function autoMode(t) {
  const { S, clickButton, evaluate, modeOf, project, sideReplies, step, toolResults, waitFor } = t;
  // ---- Auto mode ----------------------------------------------------------------------------------
  await evaluate(`window.agentApi.setPermissionMode('auto')`);
  assert.equal(await modeOf(), 'auto');
  // A read-only command runs without a prompt (decided by rule, no model call).
  toolResults.length = 0;
  S.script = [{ tool: 'run_shell', args: { command: 'ls' } }, 'Listed.'];
  await evaluate(`window.agentApi.sendMessage('what is here?')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
  assert.ok(toolResults.some(r => r.includes('src')), 'The read-only command must have run');
  assert.ok(!toolResults.some(r => r.includes('DENIED')), 'A read-only command must not ask');
  // A risky command still asks, whatever the model would say.
  sideReplies.push('ALLOW - sure');
  S.script = [{ tool: 'run_shell', args: { command: 'npm publish' } }, 'Not published.'];
  void evaluate(`window.agentApi.sendMessage('publish it')`);
  await waitFor(() => evaluate(`document.querySelector('main [data-testid="inline-approval"]')?.innerText.includes('npm publish')`), 'Auto mode must ask before a risky command, in the chat');
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'An approval for the open chat must not be a dialog');
  await clickButton('Deny');
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end after Deny');
  sideReplies.length = 0;
  // An unclear command goes to the safety check; ALLOW lets it run.
  toolResults.length = 0;
  sideReplies.push('ALLOW - creates a folder in the project');
  S.script = [{ tool: 'run_shell', args: { command: 'mkdir -p auto-made' } }, 'Made it.'];
  await evaluate(`window.agentApi.sendMessage('make the folder')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
  assert.equal(existsSync(join(project, 'auto-made')), true, 'A command the safety check allowed must run');
  await evaluate(`window.agentApi.sendMessage('/auto-log')`);
  await waitFor(() => evaluate(`document.body.innerText.includes('Auto mode decisions')`), '/auto-log did not print');
  const autoLog = await evaluate(`document.body.innerText`);
  assert.ok(autoLog.includes('only reads') && autoLog.includes('publishes or signs in to a registry') && autoLog.includes('creates a folder in the project'), 'The log must explain each decision');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  step('Auto mode: read-only commands run, risky ones ask, unclear ones follow the safety check, and /auto-log explains each');
}
