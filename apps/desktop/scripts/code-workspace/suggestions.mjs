import assert from 'node:assert/strict';

/**
 * The `suggestions` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function suggestions(t) {
  const { S, composer, evaluate, idle, setComposer, shot, showCodeChat, sleep, step, waitFor } = t;
  // ---- Prompt suggestions -------------------------------------------------------------------------
  // Start from the Code chat, whatever page an earlier group left in front (parallel-modes leaves Finance).
  await showCodeChat(S.codeChat);
  // The composer of this chat still holds an earlier draft; suggestions only show in an empty one.
  await setComposer('');
  S.suggestionReply = '"Now add a test for it"';
  S.script = ['Done with that.'];
  await evaluate(`window.agentApi.sendMessage('do the next step')`);
  await idle();
  await waitFor(async () => (await composer()).placeholder.includes('Now add a test for it'), 'The suggestion did not appear as ghost text');
  const sentBeforeTab = (await evaluate('window.agentApi.getState()')).messages.length;
  assert.equal((await composer()).value, '', 'A suggestion is ghost text, not typed text');
  await shot('prompt-suggestion');
  await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))`);
  await waitFor(async () => (await composer()).value === 'Now add a test for it', 'Tab did not put the suggestion in the message box');
  await sleep(300);
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, sentBeforeTab, 'Accepting a suggestion must not send it');
  // A slash command and "NONE" produce no suggestion.
  S.suggestionReply = 'NONE';
  await setComposer('');
  S.script = ['Another answer.'];
  await evaluate(`window.agentApi.sendMessage('and again')`);
  await idle();
  await sleep(600);
  assert.ok(!(await composer()).placeholder.includes('Tab to use'), 'NONE must show no suggestion');
  step('prompt suggestions: shown as ghost text after an answer, Tab fills the box without sending, NONE shows nothing');
}
