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
  const { S, evaluate, idle, showCodeChat, step, systemPrompts, toolResults, userPrompts, waitFor } = t;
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
  } finally {
    // Leave the mode as it was found.
    S.script = [];
    await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
  }
  step('background commands: a command that passes its timeout keeps running and wakes the chat with its output when it ends; run_in_background returns at once and reports a failure the same way');
}
