import assert from 'node:assert/strict';

/**
 * The `parallel` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function parallel(t) {
  const { S, activity, clickButton, evaluate, idle, openChat, setComposer, setLimits, shot, sleep, step, waitFor } = t;
  // ---- Chats working in parallel ----------------------------------------------------------------
  S.chatA = (await evaluate('window.agentApi.getState()')).sessionName;
  assert.equal(S.chatA, S.codeChat);

  // Chat A asks for approval and waits. Starting a new chat must not stop it.
  // One shared queue of scripted replies, in the order the two chats will ask for them.
  S.script = [{ tool: 'run_shell', args: { command: 'echo from-chat-a' } }, 'Reply in chat B.', 'Chat A finished.'];
  void evaluate(`window.agentApi.sendMessage('run the command')`);
  await waitFor(() => evaluate(`document.body.innerText.includes('from-chat-a')`), 'Chat A did not ask for approval');
  await evaluate(`window.agentApi.newSession('chat')`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'The new chat did not open');
  S.state = await evaluate('window.agentApi.getState()');
  S.chatB = S.state.sessionName;
  assert.notEqual(S.chatB, S.chatA);
  assert.equal(S.state.processing, false, 'The new chat is idle');
  let seen = await activity();
  assert.deepEqual(seen.running, [S.chatA], 'Chat A must still be working in the background');
  assert.deepEqual(seen.waiting.map(w => [w.sessionName, w.kind]), [[S.chatA, 'approval']], 'Its approval must be in the inbox');
  assert.ok(seen.waiting[0].summary.length > 0);
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"], [data-testid="inline-approval"]')`), false, 'Chat A\'s approval must not show in chat B');
  // The rail shows the inbox with a count, and the inbox lists the chat without any approve button.
  await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Waiting for you"], button[title="Waiting for you"]')`), 'The inbox button did not appear on the rail');
  await evaluate(`document.querySelector('button[aria-label="Waiting for you"], button[title="Waiting for you"]').click()`);
  await waitFor(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes('Approval')`), 'The inbox did not list the waiting chat');
  const inbox = await evaluate(`document.querySelector('[role="dialog"]').innerText`);
  assert.ok(!/Allow once|Always allow|Deny/.test(inbox), 'The inbox must not offer to approve anything');
  await shot('waiting-inbox');
  await clickButton('Close');
  step('parallel: starting a new chat leaves a working chat running; its approval waits in the inbox');

  // Chat B works while A waits: two agents alive at once.
  await evaluate(`window.agentApi.sendMessage('hello from b')`);
  await idle();
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.sessionName, S.chatB);
  assert.ok(S.state.messages.some(m => String(m.content).includes('Reply in chat B.')));
  assert.ok(!S.state.messages.some(m => String(m.content).includes('run the command')), 'Chat B must not contain chat A\'s messages');
  assert.deepEqual((await activity()).running, [S.chatA]);
  step('parallel: a second chat answers while the first is still waiting');

  // Opening A again shows its own approval in its conversation; answering continues A.
  await openChat(S.chatA);
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.sessionName, S.chatA);
  assert.equal(S.state.processing, true, 'Chat A is still mid-task');
  await waitFor(() => evaluate(`document.querySelector('main [data-testid="inline-approval"]')?.innerText.includes('from-chat-a')`), 'Chat A\'s approval was not shown again in its chat');
  assert.deepEqual((await activity()).waiting, [], 'The open chat\'s approval is not in the inbox');
  await clickButton('Deny');
  await idle();
  S.state = await evaluate('window.agentApi.getState()');
  assert.ok(S.state.messages.some(m => String(m.content).includes('Chat A finished.')), 'Chat A must finish its own task');
  assert.ok(!S.state.messages.some(m => String(m.content).includes('Reply in chat B.')), 'Chat A must not contain chat B\'s messages');
  assert.deepEqual((await activity()).running, []);
  step('parallel: reopening the first chat shows its approval; answering lets it finish');

  // A reply still streaming when the user leaves: the chat finishes in the background.
  S.script = [{ hold: 'Finished in the background.' }];
  void evaluate(`window.agentApi.sendMessage('long task')`);
  await waitFor(async () => (await activity()).running.includes(S.chatA), 'Chat A did not start working');
  await sleep(200);
  await openChat(S.chatB);
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.chatB);
  assert.deepEqual((await activity()).running, [S.chatA]);
  S.releaseHeld();
  await waitFor(async () => (await activity()).finished.includes(S.chatA), 'Chat A did not finish in the background');
  seen = await activity();
  assert.deepEqual(seen.running, []);
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.chatB, 'Finishing in the background must not change the open chat');
  await openChat(S.chatA);
  S.state = await evaluate('window.agentApi.getState()');
  assert.ok(S.state.messages.some(m => String(m.content).includes('Finished in the background.')), 'The background reply must be in the chat');
  assert.equal(S.state.processing, false);
  assert.ok(!(await activity()).finished.includes(S.chatA), 'Opening the chat clears its finished mark');
  step('parallel: a chat left mid-reply finishes in the background and keeps its answer');

  // Stop a background chat by name; the open chat is untouched.
  S.script = [{ hold: 'never shown' }];
  void evaluate(`window.agentApi.sendMessage('another long task')`);
  await waitFor(async () => (await activity()).running.includes(S.chatA), 'Chat A did not start working');
  await sleep(200);
  await openChat(S.chatB);
  await evaluate(`window.agentApi.stopSession(${JSON.stringify(S.chatA)})`);
  await waitFor(async () => !(await activity()).running.includes(S.chatA), 'Stopping the background chat did not end it');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.chatB);
  S.releaseHeld();
  assert.ok(await evaluate(`window.agentApi.deleteSession('no-such-chat').then(() => true, () => true)`));
  step('parallel: a background chat can be stopped by name without touching the open chat');

  // The cap on working chats.
  await setLimits({ maxRunningSessions: 1 });
  await openChat(S.chatA);
  S.script = [{ hold: 'held under the cap' }];
  void evaluate(`window.agentApi.sendMessage('occupy the only slot')`);
  await waitFor(async () => (await activity()).running.includes(S.chatA), 'Chat A did not start working');
  await sleep(200);
  await openChat(S.chatB);
  const beforeCap = (await evaluate('window.agentApi.getState()')).messages.length;
  const capped = await evaluate(`window.agentApi.sendMessage('one too many')`);
  assert.equal(capped.started, false, 'A chat over the cap must not start');
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, beforeCap, 'A refused message must not be added to the chat');
  assert.equal(capped.waitingForSlot, true, 'A message over the cap is told to wait for a slot (the queue offers it again), not reported as an error');
  const slashCapped = await evaluate(`window.agentApi.sendMessage('/context')`);
  assert.equal(slashCapped.waitingForSlot, undefined, 'A slash command never waits for a slot');
  assert.ok((await evaluate('window.__errors')).some(m => m.includes('already working')), 'A command over the cap still explains the cap');
  // Typed in the composer, a message over the cap waits in the queue and starts by itself when a slot frees.
  await setComposer('queued over the cap');
  await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await sleep(1500);
  assert.equal((await evaluate('window.agentApi.getState()')).messages.some(m => m.content === 'queued over the cap'), false, 'The message waits while every slot is taken');
  S.releaseHeld();
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => m.content === 'queued over the cap'), 'The waiting message did not start when a slot freed', 30000);
  await idle();
  await waitFor(async () => (await activity()).running.length === 0, 'Chat A did not finish');
  await openChat(S.chatA);
  await idle();
  // Back to the default, so a group that runs after this one can have several chats working.
  await setLimits({ maxRunningSessions: 8 });
  step('parallel: no more chats work at once than "Maximum running chats" allows');
}
