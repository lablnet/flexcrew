import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `steering` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * A message written while the agent works is queued as usual. "Add to this turn" hands it to the
 * running turn: the agent gets it before its next step, the turn is not stopped, and the message
 * is sent exactly once. One the turn never gets to is sent the normal way afterwards.
 */
export default async function steering(t) {
  const { S, evaluate, idle, setComposer, showCodeChat, sleep, step, userPrompts, waitFor } = t;
  await showCodeChat(S.codeChat);
  const state = () => evaluate('window.agentApi.getState()');
  const modeBefore = (await state()).permissionMode ?? 'ask';
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  const typeAndQueue = async text => {
    await setComposer(text);
    await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  };
  const rows = () => evaluate(`Array.from(document.querySelectorAll('[aria-label="Queued messages"] li')).map(row => row.textContent)`);
  const steerButton = `document.querySelector('[aria-label="Queued messages"] button[aria-label^="Add to this turn"]')`;
  const countOf = async text => (await state()).messages.filter(message => message.role === 'user' && message.content === text).length;
  // A turn busy for two seconds (a slow model reply), then one quick step, then one more model call. No shell
  // command, so this runs the same on every system.
  const SLOW_STEP = { wait: 2000, then: { tool: 'list_files', args: { path: '.' } } };
  let awayFile;
  try {
    // ---- Taken by the running turn --------------------------------------------------------------
    // The turn is busy, then makes one more model call: that call must carry the message.
    S.script = [SLOW_STEP, 'Finished, using tabs as you asked.'];
    const promptsBefore = userPrompts.length;
    void evaluate(`window.agentApi.sendMessage('format the file')`);
    await waitFor(async () => (await state()).processing, 'The turn did not start');
    await typeAndQueue('use tabs, not spaces');
    await waitFor(async () => (await rows()).some(row => row.includes('use tabs, not spaces')), 'A message typed while the agent works must wait in the queue');
    // The row can be drawn a render before the window has taken in that the turn runs, so wait for the button.
    await waitFor(async () => evaluate(`!!${steerButton}`), 'A waiting text message must offer "Add to this turn" while a turn runs');
    await evaluate(`${steerButton}.click(); true`);
    await waitFor(async () => (await rows()).some(row => row.includes('Joining this turn')), 'The row must show the message is joining the turn');
    assert.equal((await state()).processing, true, 'Adding to the turn must not stop it');

    await idle();
    await waitFor(async () => (await rows()).length === 0, 'A message the turn took must leave the queue');
    // Side requests (a suggestion for the next message) also reach the model; only the agent's own are looked at.
    const carried = userPrompts.slice(promptsBefore).filter(prompt => prompt.startsWith('use tabs, not spaces'));
    assert.equal(carried.length, 1, 'Exactly one step of the agent must carry the message');
    assert.ok(carried[0].includes('The user sent this while you were working'), 'The message must reach the agent with its note');
    const now = await state();
    const order = now.messages.filter(message => message.role === 'user' || message.role === 'assistant').slice(-3).map(message => [message.role, message.content]);
    assert.deepEqual(order, [['user', 'format the file'], ['user', 'use tabs, not spaces'], ['assistant', 'Finished, using tabs as you asked.']], 'The message must sit in the conversation before the answer that used it');
    await sleep(900);
    assert.equal(await countOf('use tabs, not spaces'), 1, 'A message the turn took must not be sent a second time');
    assert.equal((await state()).processing, false, 'Nothing further must start');

    // ---- Not taken: the turn ends first ---------------------------------------------------------
    // The reply is held, so the turn has no further step. The message must then go out the normal way, once.
    S.script = [{ hold: 'A plain answer.' }, 'Answer to the follow-up.'];
    void evaluate(`window.agentApi.sendMessage('just answer')`);
    await waitFor(async () => (await state()).processing, 'The second turn did not start');
    await typeAndQueue('and one more thing');
    await waitFor(() => evaluate(`!!${steerButton}`), 'The second message must offer "Add to this turn"');
    await evaluate(`${steerButton}.click(); true`);
    await waitFor(async () => (await rows()).some(row => row.includes('Joining this turn')), 'The second message must be marked as joining');
    S.releaseHeld();
    await waitFor(async () => JSON.stringify((await state()).messages.at(-1)).includes('Answer to the follow-up.'), 'A message the turn did not take must be sent as an ordinary message afterwards', 20000);
    await idle();
    assert.equal(await countOf('and one more thing'), 1, 'It must be sent exactly once');
    const later = userPrompts.filter(prompt => prompt.startsWith('and one more thing'));
    assert.ok(later.length >= 1 && later.every(prompt => !prompt.includes('The user sent this while you were working')), 'Sent the normal way, it carries no steering note');
    assert.equal((await rows()).length, 0, 'The queue must be empty afterwards');

    // ---- Cleared while joining: not delivered at all -------------------------------------------
    S.script = [SLOW_STEP, 'Finished without it.'];
    let from = userPrompts.length;
    void evaluate(`window.agentApi.sendMessage('do the slow thing')`);
    await waitFor(async () => (await state()).processing, 'The third turn did not start');
    await typeAndQueue('drop this message');
    await waitFor(() => evaluate(`!!${steerButton}`), 'The third message must offer "Add to this turn"');
    await evaluate(`${steerButton}.click(); true`);
    await waitFor(async () => (await rows()).some(row => row.includes('Joining this turn')), 'The third message must be marked as joining');
    await evaluate(`Array.from(document.querySelectorAll('[aria-label="Queued messages"] button')).find(button => button.textContent.trim() === 'Clear all').click(); true`);
    await idle();
    await sleep(900);
    assert.ok(!userPrompts.slice(from).some(prompt => prompt.startsWith('drop this message')), 'A message cleared from the queue must not reach the agent');
    assert.equal(await countOf('drop this message'), 0, 'A cleared message must not be in the conversation');
    assert.equal((await state()).processing, false);

    // ---- The user switches chats before the agent takes it: still exactly once -------------------
    S.script = [SLOW_STEP, 'Finished in the background.'];
    from = userPrompts.length;
    void evaluate(`window.agentApi.sendMessage('work while I look elsewhere')`);
    await waitFor(async () => (await state()).processing, 'The fourth turn did not start');
    await typeAndQueue('one detail for later');
    await waitFor(() => evaluate(`!!${steerButton}`), 'The fourth message must offer "Add to this turn"');
    await evaluate(`${steerButton}.click(); true`);
    await waitFor(async () => (await rows()).some(row => row.includes('Joining this turn')), 'The fourth message must be marked as joining');
    await evaluate(`window.agentApi.newSession('build')`);
    const elsewhere = (await state()).sessionName;
    assert.notEqual(elsewhere, S.codeChat, 'Another chat must be open while the first one works');
    // The first chat takes the message and finishes while it is not the open chat.
    await waitFor(() => userPrompts.slice(from).some(prompt => prompt.startsWith('one detail for later')), 'The working chat must take the message though another chat is open', 20000);
    await sleep(1500);
    await showCodeChat(S.codeChat);
    await idle();
    await sleep(1200);
    assert.equal(await countOf('one detail for later'), 1, 'A message taken while another chat was open must not be sent again on return');
    assert.equal((await rows()).length, 0, 'It must not be waiting in the queue any more');
    assert.equal((await state()).processing, false, 'Nothing further must start');
    await t.api('deleteSession', elsewhere);

    // ---- Alt+Enter: written and added to the turn in one step ------------------------------------
    // Opening the chat again put it back on the mode from Settings; the command below must not wait for a click.
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    S.script = [SLOW_STEP, 'Finished with the shortcut message.'];
    from = userPrompts.length;
    void evaluate(`window.agentApi.sendMessage('one more slow thing')`);
    await waitFor(async () => (await state()).processing, 'The fifth turn did not start');
    await setComposer('sent with the shortcut');
    await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, cancelable: true }))`);
    await waitFor(async () => (await rows()).some(row => row.includes('sent with the shortcut') && row.includes('Joining this turn')), 'Alt+Enter must queue the draft and add it to the turn in one step');
    await idle();
    await sleep(900);
    assert.equal(userPrompts.slice(from).filter(prompt => prompt.startsWith('sent with the shortcut') && prompt.includes('The user sent this while you were working')).length, 1, 'The shortcut message must reach the agent in the running turn');
    assert.equal(await countOf('sent with the shortcut'), 1, 'It must be in the conversation once');

    // ---- A chat opened while it works shows what its turn has done so far ------------------------
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    awayFile = join((await state()).codeWorkspaceFolder, 'away.txt');
    writeFileSync(awayFile, 'done-while-away');
    S.script = [{ tool: 'read_file', args: { path: 'away.txt' } }, { hold: 'Finished after you came back.' }];
    void evaluate(`window.agentApi.sendMessage('work while I am in another chat')`);
    await waitFor(async () => (await state()).processing, 'The sixth turn did not start');
    await evaluate(`window.agentApi.newSession('build')`);
    const other = (await state()).sessionName;
    // The step runs and its result arrives while the other chat is shown; the answer is still held.
    await sleep(2500);
    // `showCodeChat` waits for an idle chat; this one is meant to be still working, so it is opened directly.
    await t.openChat(S.codeChat);
    await waitFor(async () => (await state()).sessionName === S.codeChat, 'The working chat did not open');
    assert.equal((await state()).processing, true, 'The chat must still be working when it is opened again');
    // The transcript shows the step the turn made while the other chat was open (its output is folded, so the step's label is what is visible).
    await waitFor(() => evaluate(`document.body.textContent.includes('Read · away.txt')`), 'A chat opened while it works must show what its turn did while it was not shown');
    assert.ok(((await state()).liveTurn?.items ?? []).some(item => item.role === 'tool' && item.content.includes('done-while-away')) || await evaluate(`document.body.textContent.includes('Read · away.txt')`), 'The step and its result must be there');
    S.releaseHeld();
    await idle();
    assert.ok((await state()).messages.some(message => message.content.includes('Finished after you came back.')), 'The turn must finish normally');
    await t.api('deleteSession', other);

    // ---- With "Messages sent while the agent works join its task" on, plain Enter joins the turn ----
    // Most groups run with it off (the harness turns it off at startup), so a message waits as before.
    await t.setLimits({ addToRunningTurn: true });
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    S.script = [{ tool: 'run_shell', args: { command: 'sleep 2; echo enter-step' } }, 'Done. Your Resend key question is answered at the end.'];
    from = userPrompts.length;
    void evaluate(`window.agentApi.sendMessage('set up the mailer')`);
    await waitFor(async () => (await state()).processing, 'The seventh turn did not start');
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Add to this turn"]')`), 'While the agent works the send button must say it adds to this turn');
    await typeAndQueue('how should I add the resend key?');
    await waitFor(async () => (await rows()).some(row => row.includes('how should I add the resend key?') && row.includes('Joining this turn')), 'Enter must add the message to the running turn when the setting is on');
    await idle();
    await sleep(900);
    const joined = userPrompts.slice(from).filter(prompt => prompt.startsWith('how should I add the resend key?'));
    assert.equal(joined.length, 1, 'The message must reach the agent once, inside the running turn');
    assert.ok(joined[0].includes('acknowledge it') && joined[0].includes('address it explicitly in your final reply'), 'The agent must be told to acknowledge the message and answer it before finishing');
    assert.equal(await countOf('how should I add the resend key?'), 1, 'It must be in the conversation once');
    // Alt+Enter is now the way to queue for later.
    S.script = [{ tool: 'run_shell', args: { command: 'sleep 2; echo queue-step' } }, 'First done.', 'Second done.'];
    void evaluate(`window.agentApi.sendMessage('first job')`);
    await waitFor(async () => (await state()).processing, 'The eighth turn did not start');
    await setComposer('second job, later');
    await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, cancelable: true }))`);
    await waitFor(async () => (await rows()).some(row => row.includes('second job, later') && !row.includes('Joining this turn')), 'Alt+Enter must queue the message for after the turn when Enter joins it');
    await waitFor(async () => JSON.stringify((await state()).messages.at(-1)).includes('Second done.'), 'The queued message must be sent after the turn', 20000);
    await idle();
    await t.setLimits({ addToRunningTurn: false });

    // ---- Refused for another chat ---------------------------------------------------------------
    assert.ok(await evaluate(`window.agentApi.steerMessage('code-some-other-chat', 'x1', 'hello').then(() => false, () => true)`), 'A message for another chat must be refused');
    assert.equal(await evaluate(`window.agentApi.steerMessage(${JSON.stringify(S.codeChat)}, 'x2', 'hello')`), false, 'Nothing can be added when no turn is running');
  } finally {
    if (awayFile) rmSync(awayFile, { force: true });
    S.script = [];
    await setComposer('');
    await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
  }
  step('add to running turn: with the setting on, Enter joins the running turn, the agent is told to acknowledge and answer it, and Alt+Enter queues for later');
  step('live turn: a chat opened while it works shows what its turn did while another chat was shown');
  step('steering shortcut: Alt+Enter queues the draft and adds it to the running turn in one step');
  step('steering edge cases: a message cleared while joining is not delivered, and one taken while another chat is open is not sent again');
  step('steering: "Add to this turn" hands a waiting message to the running turn before its next step without stopping it; one the turn never reaches is sent the normal way; each exactly once');
}
