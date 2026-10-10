import assert from 'node:assert/strict';

/**
 * The `context` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function context(t) {
  const { S, composer, evaluate, idle, setComposer, shot, sleep, step, waitFor } = t;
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
  // Clicking the ring in the header runs /context, exactly as typing it would, and draws another
  // card. A message that is being written stays in the box.
  const ring = `document.querySelector('header.chat-header button[aria-label^="Context "]')`;
  assert.ok(await evaluate(`!!${ring}`), 'The context ring must be a button in the chat header');
  const cards = () => evaluate(`document.querySelectorAll('section[aria-label="Context usage"]').length`);
  const before = await cards();
  await setComposer('half a message');
  await evaluate(`${ring}.click(); true`);
  await waitFor(async () => (await cards()) === before + 1, 'Clicking the context ring did not show the context card');
  await idle();
  assert.equal((await composer()).value, 'half a message', 'Running /context from the ring must not touch a draft');
  await setComposer('');

  // While the chat is working the ring waits: the command would otherwise cut into the turn.
  S.script = [{ hold: 'Held while the ring is tried.' }];
  void evaluate(`window.agentApi.sendMessage('a long task')`);
  await waitFor(() => evaluate(`${ring}.disabled`), 'The ring must be unavailable while the chat is working');
  const duringTurn = await cards();
  await evaluate(`${ring}.click(); true`);
  await sleep(300);
  assert.equal(await cards(), duringTurn, 'The ring must not run /context while the chat is working');
  S.releaseHeld();
  await idle();
  await waitFor(() => evaluate(`!${ring}.disabled`), 'The ring must be available again when the turn ends');
  step('context ring: a click shows the context card and leaves a draft alone; it is unavailable while the chat is working');
}
