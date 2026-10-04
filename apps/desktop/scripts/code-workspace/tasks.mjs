import assert from 'node:assert/strict';

/**
 * The `tasks` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function tasks(t) {
  const { S, dockExists, docked, evaluate, openChat, setDock, shot, sleep, step, waitFor } = t;
  // ---- Tasks pane: commands the agent started in the background, with Stop ---------------------------
  await setDock(['tasks']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Tasks'), 'The Tasks pane did not dock');
  assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('No background tasks')`), 'An empty Tasks pane says so');
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  S.reply = 'Started.';
  S.script = [{ tool: 'start_background_task', args: { command: 'echo task-output-marker; sleep 60' } }, 'Started.'];
  await evaluate(`window.agentApi.sendMessage('start a task')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The background task turn did not end', 20000);
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('sleep 60')`), 'The docked Tasks pane did not list the running task', 10000);
  assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('1 running')`), 'The pane counts running tasks');
  const taskBox = await evaluate(`(() => { const el = document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]'); const r = el.getBoundingClientRect(); const aside = document.querySelector('aside[aria-label="Docked panes"]').getBoundingClientRect(); const chat = document.querySelector('textarea')?.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), asideW: Math.round(aside.width), vis: getComputedStyle(el).visibility, op: getComputedStyle(el).opacity, win: innerWidth, chatW: chat ? Math.round(chat.width) : null }; })()`);
  console.log('tasks pane box', JSON.stringify(taskBox));
  assert.ok(taskBox.w > 200 && taskBox.h > 150 && taskBox.vis === 'visible' && taskBox.op === '1', 'The docked Tasks pane has a real size and is visible');
  await sleep(1200);
  // Output shows the end of the task's log.
  await evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Tasks"] button')).find(b => b.textContent.trim() === 'Output').click()`);
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"] pre')?.textContent.includes('task-output-marker') ?? false`), 'The task output did not show', 10000);
  await shot('dock-tasks');
  await evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] button')).find(b => b.title === 'Stop task').click()`);
  await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('1 running')`), 'Stop did not stop the task', 10000);
  // Clear finished removes the stopped task from the list.
  await waitFor(() => evaluate(`!![...document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Tasks"] button')].find(b => b.textContent.trim() === 'Clear finished')`), 'Clear finished was not offered for a stopped task', 10000);
  await evaluate(`[...document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Tasks"] button')].find(b => b.textContent.trim() === 'Clear finished').click()`);
  await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('echo task-output-marker')`), 'Clear finished did not remove the task', 10000);
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close tasks"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the Tasks pane must remove the dock');
  step('tasks: a running background task appears in the docked pane, counts as running, and Stop ends it');
}
