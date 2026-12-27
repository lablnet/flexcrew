import assert from 'node:assert/strict';

/**
 * The `research` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * Research is a per-chat switch: the + menu turns it on, a chip shows it and turns it off, and while
 * it is on each turn's request carries the research instructions (with specialists in Code, without
 * in Chat). It stays with its chat and is off in a new one. `t` carries the harness helpers.
 */
export default async function research(t) {
  const { S, api, evaluate, idle, shot, step, systemPrompts, userPrompts, waitFor } = t;
  const state = () => evaluate('window.agentApi.getState()');
  const NOTE = 'RESEARCH IS ON';
  // The step of the instructions that sends research specialists (only where the agent has them).
  const DELEGATE = 'give each part to a `research` specialist';
  const chip = `document.querySelector('button[aria-label="Turn off Research"]')`;
  const openPlusMenu = () => evaluate(`(() => { const b = document.querySelector('button[title="Add attachment"]'); if (!b) return false; b.click(); return true; })()`);
  const researchItem = `document.querySelector('[role="menuitemcheckbox"]')`;
  // Runs one turn and returns the system text of every model request it made.
  const turn = async (text, reply) => {
    const from = systemPrompts.length;
    S.script = [reply];
    await evaluate(`window.agentApi.sendMessage(${JSON.stringify(text)})`);
    await idle();
    assert.ok(userPrompts.some(prompt => prompt.includes(text)), `No request was sent for "${text}"`);
    return systemPrompts.slice(from);
  };
  const carries = (sent, part) => sent.some(prompt => prompt.includes(part));

  try {
    // ---- The + menu turns it on; the chip shows it ----------------------------------------------
    await api('newSession', 'build', { keepWorkspace: true });
    await waitFor(async () => (await state()).agentMode === 'build', 'No Code chat');
    const codeChat = (await state()).sessionName;
    assert.ok(await openPlusMenu(), 'The composer has no + menu');
    await waitFor(() => evaluate(`!!${researchItem}`), 'The + menu has no Research item');
    assert.equal(await evaluate(`${researchItem}.getAttribute('aria-checked')`), 'false');
    await evaluate(`${researchItem}.click(); true`);
    await waitFor(async () => (await state()).research === true, 'Research did not turn on');
    await waitFor(() => evaluate(`!!${chip}`), 'The Research chip is not shown');
    await shot('research-chip');

    const first = await turn('What changed in the latest TypeScript release?', 'Here is what I found [1].\n\nSources\n[1] Example, https://example.com');
    assert.ok(carries(first, NOTE), 'The turn was sent without the research instructions');
    assert.ok(carries(first, DELEGATE), 'A Code chat is not told it can send research specialists');
    // The instructions are for the model only: the saved conversation keeps the user's words.
    const saved = (await state()).messages.filter(m => m.role === 'user').map(m => String(m.content));
    assert.ok(saved.every(text => !text.includes(NOTE)), 'The research instructions were saved into the conversation');
    step('research: the + menu turns Research on, the chip shows it, and the turn carries the research instructions (with specialists in Code)');

    // ---- It belongs to its chat ------------------------------------------------------------------
    await api('newSession', 'build', { keepWorkspace: true });
    await waitFor(async () => (await state()).sessionName !== codeChat, 'No new chat');
    assert.equal((await state()).research, false, 'A new chat starts with Research on');
    assert.equal(await evaluate(`${chip} === null`), true, 'The chip shows in a chat without Research');
    assert.ok(!carries(await turn('A plain question.', 'A plain answer.'), NOTE), 'A chat without Research got the research instructions');
    await api('switchSession', codeChat);
    await waitFor(async () => (await state()).sessionName === codeChat && (await state()).research === true, 'Research was not kept with its chat');

    // ---- The chip turns it off -------------------------------------------------------------------
    await waitFor(() => evaluate(`!!${chip}`), 'The chip did not come back with its chat');
    await evaluate(`${chip}.click(); true`);
    await waitFor(async () => (await state()).research === false, 'The chip did not turn Research off');
    assert.ok(!carries(await turn('One more plain question.', 'One more answer.'), NOTE), 'Research stayed on after the chip turned it off');
    step('research: it stays with its chat, a new chat starts without it, and the chip turns it off');

    // ---- Chat mode researches alone ---------------------------------------------------------------
    await api('setMode', 'chat');
    await waitFor(async () => (await state()).agentMode === 'chat', 'Chat mode did not open');
    await api('newSession', 'chat');
    const chatName = (await state()).sessionName;
    await api('setResearch', chatName, true);
    await waitFor(async () => (await state()).research === true, 'Research did not turn on in Chat');
    const chatTurn = await turn('Compare two note-taking apps.', 'Compared [1].');
    assert.ok(carries(chatTurn, NOTE), 'A Chat turn was sent without the research instructions');
    assert.ok(!carries(chatTurn, DELEGATE), 'Chat, which has no specialists, was told to start them');
    await api('setResearch', chatName, false);
    step('research: Chat gets the research instructions without specialists');
  } finally {
    await api('setMode', 'build').catch(() => undefined);
  }
}
