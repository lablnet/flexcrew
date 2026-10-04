import assert from 'node:assert/strict';

/**
 * The `context` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function context(t) {
  const { evaluate, shot, step, waitFor } = t;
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
}
