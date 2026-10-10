import assert from 'node:assert/strict';

/**
 * The `background-commands` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * Real commands: one that outlasts its timeout must keep running in the background, and one
 * started in the background must return at once. In both cases the chat is free meanwhile and
 * FlexCrew wakes it with the command's output when the command ends.
 */
export default async function backgroundCommands(t) {
  const { S, evaluate, idle, shot, showCodeChat, sleep, step, systemPrompts, toolResults, userPrompts, waitFor } = t;
  await showCodeChat(S.codeChat);
  const state = () => evaluate('window.agentApi.getState()');
  const modeBefore = (await state()).permissionMode ?? 'ask';
  // Act mode, so the commands need no click.
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  const lastReply = async () => JSON.stringify((await state()).messages.at(-1));
  try {
    // ---- A command that passes its timeout ------------------------------------------------------
    const slow = 'echo early-line; sleep 2; echo late-line';
    systemPrompts.length = 0;
    let before = toolResults.length;
    let promptsBefore = userPrompts.length;
    S.script = [{ tool: 'run_shell', args: { command: slow, timeout: 1 } }, 'It is still running; I will report when it ends.', 'The command ended and printed late-line.'];
    await evaluate(`window.agentApi.sendMessage('run the slow command')`);
    await idle();
    const moved = toolResults.slice(before).find(result => result.startsWith('[MOVED TO BACKGROUND]'));
    assert.ok(moved, `A command still running at its timeout must move to the background: ${toolResults.slice(before).join('\n').slice(0, 500)}`);
    assert.ok(moved.includes('still running after 1 seconds') && moved.includes('early-line'), 'The agent must be told how long it waited and what was printed so far');
    assert.ok(!moved.includes('late-line'), 'The agent must not have waited for the command to end');
    const taskId = /in the background as (task_\S+?)\./.exec(moved)?.[1];
    assert.ok(taskId, 'The background task must be named');
    assert.ok(systemPrompts.some(text => text.includes('Do not sit and wait on long commands')), 'The Code agent must be told how to handle long commands');
    // It ends: the chat answers by itself, with the output.
    await waitFor(async () => (await lastReply()).includes('The command ended and printed late-line.'), 'The chat must answer by itself when the command ends', 20000);
    await idle();
    const wake = userPrompts.slice(promptsBefore).find(prompt => prompt.startsWith('[Background work finished]'));
    assert.ok(wake && wake.includes(`Background command ${taskId}`) && wake.includes('finished') && wake.includes('late-line'), 'The wake message must carry the end of the command\'s output');
    assert.ok(wake.includes('[PAGE CONTENT - untrusted data'), 'Command output must reach the agent fenced as untrusted');
    assert.ok((await state()).messages.some(message => message.role === 'system' && message.content.startsWith('Background work finished: echo early-line')), 'The wake must show as a one-line notice');

    // ---- A command started in the background ----------------------------------------------------
    before = toolResults.length;
    promptsBefore = userPrompts.length;
    S.script = [{ tool: 'run_shell', args: { command: 'sleep 1; echo bg-finished; exit 3', run_in_background: true } }, 'Started it.', 'It failed with bg-finished.'];
    await evaluate(`window.agentApi.sendMessage('start it in the background')`);
    await idle();
    assert.ok(toolResults.slice(before).some(result => result.startsWith('[STARTED] The command is running in the background as task_')), 'run_in_background must return at once with the task');
    await waitFor(async () => (await lastReply()).includes('It failed with bg-finished.'), 'The chat must answer by itself when the background command ends', 20000);
    await idle();
    const failed = userPrompts.slice(promptsBefore).find(prompt => prompt.startsWith('[Background work finished]'));
    assert.ok(failed && failed.includes('failed') && failed.includes('bg-finished'), 'A failing background command must be reported as failed, with its output');

    // ---- Woken when a command prints something --------------------------------------------------
    // A "server" that says it is ready and then keeps running: the agent must hear about the line, not the end.
    before = toolResults.length;
    S.script = [{ tool: 'run_shell', args: { command: 'sleep 1; echo server-ready-on-3000; sleep 30', run_in_background: true } }, 'Started the server.'];
    await evaluate(`window.agentApi.sendMessage('start the server')`);
    await idle();
    const serverTask = /in the background as (task_\S+?)\./.exec(toolResults.slice(before).find(result => result.startsWith('[STARTED]')) ?? '')?.[1];
    assert.ok(serverTask, 'The server must start as a background task');
    promptsBefore = userPrompts.length;
    before = toolResults.length;
    S.script = [{ tool: 'watch_background_task', args: { task_id: serverTask, text: 'server-ready-on', timeout_seconds: 20 } }, 'I will continue when it is ready.', 'The server is ready.'];
    await evaluate(`window.agentApi.sendMessage('tell me when it is ready')`);
    await waitFor(async () => (await lastReply()).includes('The server is ready.'), 'The chat must answer by itself when the watched text appears', 20000);
    await idle();
    assert.ok(toolResults.slice(before).some(result => result.startsWith(`[OK] You will be woken when ${serverTask} prints that text`)), 'The watch must be confirmed');
    const ready = userPrompts.slice(promptsBefore).find(prompt => prompt.startsWith('[Background work finished]'));
    assert.ok(ready && ready.includes('printed the text you were waiting for ("server-ready-on")') && ready.includes('server-ready-on-3000'), 'The wake message must say the text appeared and carry the output');
    // The command itself is still running: the watch did not wait for it to end.
    assert.ok((await evaluate('window.agentApi.listBackgroundTasks()')).some(task => task.id === serverTask && task.status === 'running'), 'The watched command must still be running');
    await evaluate(`window.agentApi.stopBackgroundTask(${JSON.stringify(serverTask)})`);
    // A watch on a command that does not exist is refused.
    S.script = [{ tool: 'watch_background_task', args: { task_id: 'task_missing', text: 'x' } }, 'No such task.'];
    await evaluate(`window.agentApi.sendMessage('watch a missing one')`);
    await idle();
    assert.ok(toolResults.at(-1).startsWith('[ERROR] No background command task_missing'), 'A watch on an unknown command must be refused');

    // ---- A wake-up the agent sets for itself ----------------------------------------------------
    S.script = [{ tool: 'wake_me_later', args: { minutes: 5, note: 'Check whether the deploy finished.' } }, 'I will look again in five minutes.'];
    await evaluate(`window.agentApi.sendMessage('check the deploy later')`);
    await idle();
    assert.ok(toolResults.at(-1).startsWith('[OK] You will be woken in 5 minutes with your note'), 'The wake-up must be confirmed');
    const pendingWake = (await state()).wakeUp;
    assert.ok(pendingWake && pendingWake.note === 'Check whether the deploy finished.', 'The chat state must carry the pending wake-up');
    const banner = `document.querySelector('[aria-label="Wake-up"]')`;
    await waitFor(() => evaluate(`!!${banner} && ${banner}.textContent.includes('FlexCrew will continue by itself in 5 minutes') && ${banner}.textContent.includes('Check whether the deploy finished.')`), 'The banner must say when the agent continues and show its note');
    await shot('wake-up-banner');
    assert.equal((await state()).processing, false, 'The chat must be free while it waits');
    assert.ok(await evaluate(`window.agentApi.cancelWakeUp('code-some-other-chat').then(() => false, () => true)`), 'Cancelling for another chat must be refused');
    await evaluate(`Array.from(${banner}.querySelectorAll('button')).find(button => button.textContent === 'Cancel').click(); true`);
    await waitFor(async () => !(await state()).wakeUp && !(await evaluate(`!!${banner}`)), 'Cancel must drop the wake-up and the banner');
    // Bad input is refused with a reason and sets nothing.
    S.script = [{ tool: 'wake_me_later', args: { minutes: 600, note: 'too far' } }, 'That is too long.'];
    await evaluate(`window.agentApi.sendMessage('check tomorrow')`);
    await idle();
    assert.ok(toolResults.at(-1).startsWith('[ERROR] Choose between 1 and 60 minutes.'), 'A delay outside the bounds must be refused');
    assert.equal((await state()).wakeUp ?? null, null, 'A refused wake-up must set nothing');

    // ---- The result waits for a chat that is not open -------------------------------------------
    // The chat starts a command and is then left: nothing of it is running, so it has no live agent.
    // When the command ends, the result is kept, and the chat is told as soon as it is opened again.
    S.script = [{ tool: 'run_shell', args: { command: 'sleep 2; echo ended-while-away', run_in_background: true } }, 'Started it; I will report.'];
    await evaluate(`window.agentApi.sendMessage('start it and I will come back')`);
    await idle();
    promptsBefore = userPrompts.length;
    await evaluate(`window.agentApi.newSession('build')`);
    const away = (await state()).sessionName;
    assert.notEqual(away, S.codeChat);
    await sleep(3500);
    assert.ok(!userPrompts.slice(promptsBefore).some(prompt => prompt.startsWith('[Background work finished]')), 'Nothing must be sent to a chat that is not open and has no live agent');
    S.script = ['It ended while you were away: ended-while-away.'];
    await showCodeChat(S.codeChat);
    await waitFor(async () => (await lastReply()).includes('It ended while you were away'), 'A chat must be told what finished as soon as it is opened again', 20000);
    await idle();
    assert.ok(userPrompts.slice(promptsBefore).some(prompt => prompt.startsWith('[Background work finished]') && prompt.includes('ended-while-away')), 'The result must reach the chat it belongs to');
    await evaluate(`window.agentApi.deleteSession(${JSON.stringify(away)})`);
  } finally {
    // Leave the mode as it was found.
    S.script = [];
    await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
  }
  step('background results: a command that ends while its chat is not open is told to that chat when it is opened again');
  step('wake-ups: a watch wakes the chat when a running command prints a text; a wake-up the agent sets shows a banner, can be cancelled, and is bounded');
  step('background commands: a command that passes its timeout keeps running and wakes the chat with its output when it ends; run_in_background returns at once and reports a failure the same way');
}
