import assert from 'node:assert/strict';

/**
 * The `spending` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function spending(t) {
  const { S, clickButton, evaluate, idle, setLimits, shot, sleep, step, toolResults, waitFor } = t;
  // ---- Per-chat state, usage and spending limits ------------------------------------------------

  // The task list lives in the chat's own scope and still reaches the Progress panel.
  S.script = [{ tool: 'update_todos', args: { todos: [{ content: 'Check scoped todos', status: 'in_progress' }] } }, 'Tracked.'];
  await evaluate(`window.agentApi.sendMessage('track this')`);
  await idle();
  S.state = await evaluate('window.agentApi.getState()');
  assert.deepEqual(S.state.todos.map(t => [t.content, t.status]), [['Check scoped todos', 'in_progress']]);
  assert.ok(S.state.usage.session.tokens > 0, 'The chat must count what its model calls used');
  assert.ok(S.state.usage.day.tokens >= S.state.usage.session.tokens, 'Today must include this chat');
  assert.equal(S.state.budgetPause, null);
  step('per-chat state: todos set by the agent reach the app, and usage is counted per chat and per day');

  // A chat limit pauses the chat before its next model call; nothing is lost.
  // The limit is what the chat has already used, so it is reached now; Resume grants as much again.
  const chatLimit = S.state.usage.session.tokens;
  await setLimits({ chatTokenLimit: chatLimit });
  toolResults.length = 0;
  S.script = [{ tool: 'list_files', args: { path: '.' } }, 'Listed after resume.'];
  void evaluate(`window.agentApi.sendMessage('list the files')`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="alert"]')?.innerText.includes('reached its limit')`), 'The pause banner did not appear');
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.processing, true, 'A paused chat keeps its task; it is not stopped');
  assert.ok(S.state.budgetPause.message.includes(`limit of ${chatLimit.toLocaleString('en-US')} tokens`), S.state.budgetPause.message);
  assert.equal(S.script.length, 2, 'A paused chat must not call the model');
  await shot('budget-pause');
  await sleep(400);
  assert.equal(S.script.length, 2);
  await clickButton('Resume');
  await idle();
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.budgetPause, null);
  assert.ok(S.state.messages.some(m => String(m.content).includes('Listed after resume.')), 'The paused task must finish after Resume');
  assert.equal(await evaluate(`!!Array.from(document.querySelectorAll('[role="alert"]')).find(e => e.innerText.includes('reached its limit'))`), false);
  step('budget: a chat at its limit pauses before the next model call and finishes after Resume');

  // Raise limit doubles the limit in Settings until it is above what was used, and continues.
  await setLimits({ chatTokenLimit: 2 });
  S.script = ['Answered after raising the limit.'];
  void evaluate(`window.agentApi.sendMessage('one more')`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="alert"]')?.innerText.includes('reached its limit')`), 'The chat must pause again at the new limit');
  const usedBefore = (await evaluate('window.agentApi.getState()')).usage.session.tokens;
  await clickButton('Raise limit');
  await idle();
  const raised = (await evaluate('window.agentApi.getSettings()')).preferences.chatTokenLimit;
  assert.ok(raised > usedBefore && Number.isInteger(Math.log2(raised)), `The limit must be doubled past what was used (${raised} for ${usedBefore} used)`);
  assert.ok((await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Answered after raising the limit.')));
  await setLimits({ chatTokenLimit: null });
  step('budget: Raise limit saves a higher limit in Settings and the chat continues');
}
