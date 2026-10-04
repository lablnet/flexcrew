import assert from 'node:assert/strict';

/**
 * The `context` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function context(t) {
  const { composer, evaluate, setComposer, shot, sleep, step, waitFor } = t;
  // ---- /context card ----------------------------------------------------------------------------
  await evaluate(`window.agentApi.sendMessage('/context')`);
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Context usage"]')`), '/context did not draw a card');
  const card = await evaluate(`document.querySelector('section[aria-label="Context usage"]').innerText`);
  for (const label of ['Context window', 'System prompt', 'Tools', 'Skills', 'Attached files', 'Messages', 'Free', 'tokens used']) {
    assert.ok(card.includes(label), `The context card is missing "${label}"`);
  }
  const usage = (await evaluate('window.agentApi.getState()')).contextUsage;
  assert.ok(usage.total > 0 && card.includes(usage.total.toLocaleString('en-US')), 'The card must show the real context window');
  assert.equal(await evaluate(`document.body.innerText.includes('flexcrew-card')`), false, 'The raw card block must not be shown');
  await evaluate(`document.querySelector('section[aria-label="Context usage"]').scrollIntoView({ block: 'center' })`);
  await shot('context-card');
  step('/context: draws a per-category card with the real window size');

  // ---- Context ring ------------------------------------------------------------------------------
  // Clicking the ring in the header puts /compact in the message box; it is not sent.
  const ring = `document.querySelector('header.chat-header button[aria-label^="Context "]')`;
  assert.ok(await evaluate(`!!${ring}`), 'The context ring must be a button in the chat header');
  const sentBefore = (await evaluate('window.agentApi.getState()')).messages.length;
  await setComposer('');
  await evaluate(`${ring}.click(); true`);
  await waitFor(async () => (await composer()).value === '/compact', 'Clicking the context ring did not put /compact in the message box');
  await sleep(300);
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, sentBefore, 'Clicking the ring must not send anything');
  // A message that is being written is never replaced.
  await setComposer('half a message');
  await evaluate(`${ring}.click(); true`);
  await sleep(200);
  assert.equal((await composer()).value, 'half a message', 'The ring must not overwrite a draft');
  await setComposer('');
  step('context ring: a click puts /compact in the message box without sending, and leaves a draft alone');
}
