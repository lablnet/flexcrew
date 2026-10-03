import assert from 'node:assert/strict';

/**
 * The `terminal-isolation` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function terminalIsolation(t) {
  const { S, evaluate, openLink, step, waitFor } = t;
  // The terminal belongs to its chat.
  await evaluate(`window.agentApi.newSession('chat')`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'Chat mode did not open');
  assert.deepEqual((await evaluate('window.agentApi.terminalSnapshot()')).tabs, [], 'Another chat must not see this terminal');
  assert.ok(await evaluate(`window.agentApi.terminalRun('echo no').then(() => false, e => /Code and Cowork/.test(e.message))`), 'Chat mode must not run commands');
  assert.ok(await evaluate(`window.agentApi.terminalStop(${JSON.stringify(S.shellTab.id)}).then(() => false, () => true)`), 'A chat must not reach a tab of another chat');
  step('Run: a terminal is visible only to its own chat; Chat mode offers no Run');

  // Deep link back to the code chat.
  await openLink(`flexcrew://chat/${S.codeChat}`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === S.codeChat, 'The chat link did not open the chat');
  await waitFor(async () => (await evaluate('window.agentApi.terminalSnapshot()')).tabs.length === 1, 'The chat lost its terminal tab');
  step('deep link: flexcrew://chat/<name> opens that chat, with its terminal intact');
}
