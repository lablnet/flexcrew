import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `subagents` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function subagents(t) {
  const { S, endpoint, evaluate, idle, requestModels, setComposer, setLimits, shot, showCodeChat, sleep, step, systemPrompts, toolResults, userPrompts, waitFor } = t;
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
  // ---- A specialist left in the background ---------------------------------------------------------
  // The agent starts one and ends its turn. The chat is free while the specialist works; when it
  // reports, FlexCrew starts a turn by itself that carries the report, shown as one line.
  S.specialistScript = [{ hold: 'Background report: the tests live in tests/unit.' }];
  S.script = [
    { tool: 'spawn_subagent', args: { role: 'explore', label: 'Find the tests', task: 'Find where the tests live.', run_in_background: true } },
    'A specialist is looking for the tests in the background.',
  ];
  const promptsBefore = userPrompts.length;
  await evaluate(`window.agentApi.sendMessage('find the tests, but do not make me wait')`);
  await idle();
  let now = await evaluate('window.agentApi.getState()');
  assert.equal(now.processing, false, 'The chat must be free while a background specialist works');
  assert.ok(toolResults.at(-1).startsWith('[STARTED] Specialist (explore) "Find the tests" is working in the background.'), 'The agent must be told the specialist was started, not handed a report');
  assert.deepEqual(now.subagents.map(entry => [entry.label, entry.phase, entry.background]), [['Find the tests', 'running', true]], 'The background specialist must be listed as running');
  // Its card stays live after the turn, and the pane offers Stop.
  await waitFor(async () => (await cards()).some(card => card.status === 'running' && card.text.includes('Find the tests')), 'The background specialist\'s card must stay live after the turn');
  await evaluate(`Array.from(document.querySelectorAll('[data-testid="subagent-card"]')).at(-1).click(); true`);
  await waitFor(() => evaluate(`Array.from(document.querySelectorAll('section[aria-label="Specialists"] button')).some(button => button.textContent === 'Stop')`), 'The pane must offer to stop a background specialist');
  await shot('subagents-background');

  // It reports: FlexCrew wakes the chat with the report and the agent answers.
  S.script = ['The tests live in tests/unit.'];
  S.releaseHeld();
  await waitFor(async () => JSON.stringify((await evaluate('window.agentApi.getState()')).messages.at(-1)).includes('The tests live in tests/unit.'), 'The chat must answer by itself when the background specialist reports');
  await idle();
  const wake = userPrompts.slice(promptsBefore).find(prompt => prompt.startsWith('[Background work finished]'));
  assert.ok(wake && wake.includes('Specialist "Find the tests"') && wake.includes('Background report: the tests live in tests/unit.'), 'The wake message must carry the specialist\'s report');
  now = await evaluate('window.agentApi.getState()');
  const notice = now.messages.find(message => message.content.startsWith('Background work finished: Find the tests'));
  assert.ok(notice && notice.role === 'system', 'The wake message must show as a one-line notice, not as something the user wrote');
  assert.ok(!now.messages.some(message => message.role === 'user' && message.content.startsWith('[Background work finished]')), 'The raw wake message must not be shown as a user message');
  assert.equal(now.subagents[0]?.phase, 'done', 'The specialist must still be listed, as finished, in the turn that reports it');

  // A follow-up goes to the same specialist, which still has its context.
  const specialistId = now.subagents[0].id;
  S.specialistScript = ['Follow-up report: 12 test files.'];
  S.script = [{ tool: 'message_subagent', args: { id: specialistId, message: 'How many test files are there?' } }, 'There are 12 test files.'];
  await evaluate(`window.agentApi.sendMessage('how many test files?')`);
  await idle();
  assert.ok(toolResults.some(result => result.includes('Follow-up report: 12 test files.')), 'The follow-up answer must reach the main agent');
  assert.ok(userPrompts.some(prompt => prompt.includes('A follow-up from the agent you work for') && prompt.includes('How many test files are there?')), 'The specialist must be told it is a follow-up');

  // A background specialist the user stops reports nothing and starts no turn.
  S.specialistScript = [{ hold: 'never delivered' }];
  S.script = [{ tool: 'spawn_subagent', args: { role: 'explore', label: 'Slow search', task: 'Search everything.', run_in_background: true } }, 'Searching in the background.'];
  await evaluate(`window.agentApi.sendMessage('search everything in the background')`);
  await idle();
  const slow = (await evaluate('window.agentApi.getState()')).subagents.find(entry => entry.label === 'Slow search');
  assert.equal(await evaluate(`window.agentApi.stopSubagent(${JSON.stringify(S.codeChat)}, 'not-a-specialist')`), false, 'Stopping an unknown specialist must do nothing');
  assert.equal(await evaluate(`window.agentApi.stopSubagent(${JSON.stringify(S.codeChat)}, ${JSON.stringify(slow.id)})`), true, 'The background specialist must stop');
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).subagents.find(entry => entry.id === slow.id)?.phase === 'error', 'A stopped specialist must be marked as ended');
  assert.ok(await evaluate(`window.agentApi.stopSubagent('code-some-other-chat', ${JSON.stringify(slow.id)}).then(() => false, () => true)`), 'A stop that names another chat must be refused');
  S.releaseHeld();
  const messagesAfterStop = (await evaluate('window.agentApi.getState()')).messages.length;
  await sleep(600);
  now = await evaluate('window.agentApi.getState()');
  assert.equal(now.processing, false, 'A stopped specialist must not start a turn');
  assert.equal(now.messages.length, messagesAfterStop, 'A stopped specialist must not add anything to the chat');
  S.script = ['Nothing more.'];
  await evaluate(`window.agentApi.sendMessage('ok')`);
  await idle();

  // ---- A checked report: a second specialist verifies the first one's claims ----------------------
  S.specialistScript = ['Audit report: src/api.ts has no rate limit.', 'CONFIRMED: no rate limit in src/api.ts.'];
  S.script = [{ tool: 'spawn_subagent', args: { role: 'explore', label: 'Audit the API', task: 'Find missing rate limits.', verify: true } }, 'The audit is confirmed.'];
  const checkedBefore = toolResults.length;
  const checkedPrompts = userPrompts.length;
  await evaluate(`window.agentApi.sendMessage('audit the API and double-check it')`);
  await idle();
  const checked = toolResults.slice(checkedBefore).find(result => result.includes('[VERIFICATION]'));
  assert.ok(checked, `The report must come back with a verification: ${toolResults.slice(checkedBefore).join(' | ').slice(0, 400)}`);
  assert.ok(checked.includes('Audit report: src/api.ts has no rate limit.') && checked.includes('CONFIRMED: no rate limit in src/api.ts.'), 'Both the report and the second specialist\'s verdicts must reach the agent');
  assert.ok(checked.indexOf('Audit report') < checked.indexOf('[VERIFICATION]'), 'The verdicts come after the report they check');
  const checkerBrief = userPrompts.slice(checkedPrompts).find(prompt => prompt.includes('Your job is to check the report, not to redo the task.'));
  assert.ok(checkerBrief && checkerBrief.includes('Audit report: src/api.ts has no rate limit.') && checkerBrief.includes('Find missing rate limits.'), 'The second specialist must be given the task and the report to check');
  assert.equal((await evaluate('window.agentApi.getState()')).subagents.length, 1, 'The check shows under the same specialist, not as a second one');
  step('verified report: with verify a second specialist checks the report and its verdicts come back under it');

  // ---- Custom specialists and the model for search specialists ------------------------------------
  // A file in the project defines a specialist; the agent is told it exists and starts it by name.
  const folder = (await evaluate('window.agentApi.getState()')).projectRoot;
  const agentsDir = join(folder, '.flexcrew', 'agents');
  mkdirSync(agentsDir, { recursive: true });
  writeFileSync(join(agentsDir, 'doc-checker.md'), '---\ndescription: Checks that the docs match the code.\nbase: review\ntools: read_file, run_shell\nmodel: compatible:not-enabled\n---\nAlways finish with the word PINEAPPLE.\n');
  const provider = models => evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:${JSON.stringify(models)},revision:s.revision,makeDefault:true});return true;})()`);
  await provider(['fixture-chat', 'fixture-b']);
  await setLimits({ exploreModel: 'compatible:fixture-b' });
  try {
    systemPrompts.length = 0;
    requestModels.length = 0;
    S.specialistScript = ['Docs report: README is current.', 'Search report: found it.'];
    S.script = [
      { tool: 'spawn_subagent', args: { agent: 'doc-checker', task: 'Check the README.' } },
      { tool: 'spawn_subagent', args: { role: 'explore', label: 'Quick search', task: 'Find the entry point.' } },
      'Both specialists reported.',
    ];
    const customBefore = toolResults.length;
    await evaluate(`window.agentApi.sendMessage('check the docs, then find the entry point')`);
    await idle();
    assert.ok(systemPrompts[0].includes('Custom specialists defined') && systemPrompts[0].includes('- doc-checker: Checks that the docs match the code. (review)'), 'The agent must be told which custom specialists exist');
    assert.ok(systemPrompts.some(text => text.includes('Always finish with the word PINEAPPLE.')), 'The custom specialist must get its own instructions');
    const customResults = toolResults.slice(customBefore).join('\n');
    assert.ok(customResults.includes('[OK] Specialist (review) finished.') && customResults.includes('Docs report: README is current.'), 'The custom specialist\'s report must reach the agent');
    assert.ok(customResults.includes('asks for the model compatible:not-enabled, which is not enabled in Settings'), 'A model Settings does not offer must be refused, and the agent told');
    // The doc checker ran on the chat's model (its own was refused); the explore specialist on the cheaper one.
    assert.equal(requestModels.filter(model => model === 'fixture-b').length, 1, `Only the explore specialist must use the search model: ${requestModels}`);
    assert.ok(!systemPrompts.some(text => text.includes('PINEAPPLE') && text.includes('Custom specialists defined')), 'A specialist must not be told about custom specialists');

    S.script = [{ tool: 'spawn_subagent', args: { agent: 'no-such-agent', task: 'x' } }, 'No such specialist.'];
    await evaluate(`window.agentApi.sendMessage('use the missing one')`);
    await idle();
    assert.ok(toolResults.some(result => result.startsWith('[ERROR] No custom specialist is named "no-such-agent". Available: doc-checker.')), 'An unknown custom specialist must be refused with the list of known ones');
  } finally {
    // Leave settings and the project as they were found.
    rmSync(agentsDir, { recursive: true, force: true });
    await setLimits({ exploreModel: '' });
    await provider(['fixture-chat']);
  }
  step('custom specialists: a project file defines one, the agent is told and starts it by name with its instructions; a model Settings does not offer is refused; explore runs on the search model');

  // Leave the dock as it was found.
  await evaluate(`document.querySelector('section[aria-label="Specialists"] button[aria-label="Close specialists"]')?.click(); true`);
  await waitFor(async () => (await pane()) === null, 'The specialists pane did not close');
  step('subagents: two specialists from one reply work at the same time, each with a live card; a click follows one in the pane with its report; cleared on the next turn');
  step('subagents in the background: the chat is free while one works, its report wakes the chat as a one-line notice, a follow-up reaches the same specialist, and a stopped one reports nothing');
}
