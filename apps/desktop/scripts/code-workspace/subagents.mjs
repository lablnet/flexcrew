import assert from 'node:assert/strict';

/**
 * The `subagents` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function subagents(t) {
  const { S, evaluate, idle, setComposer, shot, showCodeChat, step, toolResults, userPrompts, waitFor } = t;
  // ---- Subagents in parallel ----------------------------------------------------------------------
  await showCodeChat(S.codeChat);
  await setComposer('');
  const spawn = (role, label, task) => ({ tool: 'spawn_subagent', args: { role, label, task } });
  // One reply asks for two specialists. Both of their answers are held back, so the only way both
  // cards can read "running" at once is that the two really work at the same time.
  S.script = [
    { calls: [spawn('explore', 'Map the backend', 'Find the API routes under src.'), spawn('review', 'Audit the web app', 'Review the pages under src for gaps.')] },
    { hold: 'Backend report: routes live in src/api.ts.' },
    { hold: 'Web report: pages live in src/pages.' },
    'Combined: backend and web were both reviewed.',
  ];
  const resultsBefore = toolResults.length;
  // Not awaited: the call returns when the turn ends, and this turn is held until the replies are released.
  void evaluate(`window.agentApi.sendMessage('review the backend and the web app')`);
  // Each "Spawn subagent" call in the transcript is a live card for its own specialist.
  const cards = () => evaluate(`Array.from(document.querySelectorAll('[data-testid="subagent-card"]')).map(card => ({ status: card.dataset.status, text: card.textContent }))`);
  await waitFor(async () => { const now = await cards(); return now.length === 2 && now.every(card => card.status === 'running'); }, 'The transcript must show a live card for each specialist');
  const liveCards = await cards();
  assert.ok(liveCards[0].text.includes('explore') && liveCards[0].text.includes('Map the backend'), 'The first card must show its role and name');
  assert.ok(liveCards[1].text.includes('review') && liveCards[1].text.includes('Audit the web app'), 'The second card must show its role and name');
  // One list only: the cards in the conversation, no second copy above it.
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="subagent-row"], [data-testid="subagent-panel"]').length`), 0, 'The specialists must not be listed twice');
  assert.equal((await evaluate('window.agentApi.getState()')).subagents.length, 2, 'The chat state must list both specialists');

  // Clicking a card opens that specialist on the right.
  await evaluate(`document.querySelectorAll('[data-testid="subagent-card"]')[1].click(); true`);
  const pane = () => evaluate(`(() => { const pane = document.querySelector('section[aria-label="Specialists"]'); return pane ? pane.textContent : null; })()`);
  await waitFor(async () => { const text = await pane(); return !!text && text.includes('Audit the web app') && text.includes('Review the pages under src for gaps.'); }, 'Clicking a card must open that specialist in the pane');
  await shot('subagents-parallel');

  S.releaseHeld();
  await idle();

  // The pane now shows the report of the specialist it was following.
  await waitFor(() => evaluate(`document.querySelector('[data-testid="subagent-report"]')?.textContent.includes('Web report: pages live in src/pages.') ?? false`), 'The pane must show the finished specialist\'s report');
  const done = await cards();
  assert.deepEqual(done.map(card => card.status), ['done', 'done'], 'Both cards must show as finished');
  await shot('subagents-finished');

  // Each specialist was told it is one, and got only its own task.
  const briefs = userPrompts.filter(prompt => prompt.includes('You are a subagent'));
  assert.ok(briefs.some(brief => brief.includes('Find the API routes under src.')), 'The explore specialist did not get its task');
  assert.ok(briefs.some(brief => brief.includes('Review the pages under src for gaps.')), 'The review specialist did not get its task');

  // Both reports came back to the main agent, which wrote the answer the user sees.
  const reports = toolResults.slice(resultsBefore).join('\n');
  assert.ok(reports.includes('[OK] Specialist (explore) finished.') && reports.includes('Backend report: routes live in src/api.ts.'), 'The backend report did not reach the main agent');
  assert.ok(reports.includes('[OK] Specialist (review) finished.') && reports.includes('Web report: pages live in src/pages.'), 'The web report did not reach the main agent');
  const state = await evaluate('window.agentApi.getState()');
  assert.ok(JSON.stringify(state.messages.at(-1)).includes('Combined: backend and web were both reviewed.'), 'The main agent must write the combined answer');
  assert.ok(state.subagents.every(entry => entry.phase === 'done'), 'Both specialists must be marked finished');

  // The next turn starts with a clean list.
  S.script = ['Nothing more.'];
  await evaluate(`window.agentApi.sendMessage('thanks')`);
  await idle();
  assert.equal((await evaluate('window.agentApi.getState()')).subagents.length, 0, 'Finished specialists must not carry over into the next turn');
  // Leave the dock as it was found.
  await evaluate(`document.querySelector('section[aria-label="Specialists"] button[aria-label="Close specialists"]')?.click(); true`);
  await waitFor(async () => (await pane()) === null, 'The specialists pane did not close');
  step('subagents: two specialists from one reply work at the same time, each with a live card; a click follows one in the pane with its report; cleared on the next turn');
}
