import assert from 'node:assert/strict';

/**
 * The `voice-tasks` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function voiceTasks(t) {
  const { S, activity, api, evaluate, idle, openChat, setLimits, sleep, step, waitFor } = t;
  // ---- run_flexcrew_task "in a new chat": the call's chat stays open and the new chat works in the background ----
  const voiceTask = (task, options) => evaluate(`window.agentApi.runVoiceAgentTask(${JSON.stringify(task)}, ${JSON.stringify(options)})`).then(JSON.parse);
  await openChat(S.codeChat);
  await idle();
  const callChat = (await evaluate('window.agentApi.getState()')).sessionName;
  const chatsBefore = (await evaluate('window.agentApi.listSessions()')).map(chat => chat.name);
  S.script = ['Done in the new chat.'];
  const started = await voiceTask('summarise the project', { newSession: true });
  assert.equal(started.ok, true, JSON.stringify(started));
  assert.match(started.result, /new chat/i);
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, callChat, 'The call stays in its own chat');
  const created = (await evaluate('window.agentApi.listSessions()')).map(chat => chat.name).filter(name => !chatsBefore.includes(name));
  assert.equal(created.length, 1, 'One new chat was made');
  const [newChat] = created;
  await waitFor(async () => (await activity()).finished.includes(newChat), 'The new chat did not finish in the background', 30000);
  await openChat(newChat);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Done in the new chat.')), 'The new chat did not hold the answer');
  const newState = await evaluate('window.agentApi.getState()');
  assert.ok(newState.messages.some(m => m.content === 'summarise the project'), 'The spoken task went in as a normal message of the new chat');
  await openChat(callChat);
  assert.ok(!(await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('summarise the project')), 'The call chat did not receive the task');
  step('voice-tasks: a task spoken "in a new chat" works there in the background while the call stays in its chat');

  // Anything but a plain { newSession: true } uses the current chat.
  S.script = ['Answered here.'];
  const here = await voiceTask('answer in this chat', { newSession: 'yes' });
  assert.equal(here.ok, true, JSON.stringify(here));
  assert.ok((await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Answered here.')));

  // Not from a chat kind that cannot work in the background.
  await api('setMode', 'design');
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'design', 'Design did not open');
  const refusedDesign = await voiceTask('new chat please', { newSession: true });
  assert.equal(refusedDesign.ok, false);
  assert.match(refusedDesign.error, /Code, Cowork or Chat/);
  await api('setMode', 'build');
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'build', 'Code did not open');
  await openChat(callChat);

  // The running-chat cap.
  await setLimits({ maxRunningSessions: 1 });
  S.script = [{ hold: 'held' }];
  void evaluate(`window.agentApi.sendMessage('occupy the slot')`);
  await waitFor(async () => (await activity()).running.includes(callChat), 'The call chat did not start working');
  await sleep(200);
  const capped = await voiceTask('one chat too many', { newSession: true });
  assert.equal(capped.ok, false);
  assert.match(capped.error, /Too many/);
  assert.equal((await evaluate('window.agentApi.listSessions()')).length, chatsBefore.length + 1, 'No chat was made over the cap');
  S.releaseHeld();
  await idle();
  await setLimits({ maxRunningSessions: 8 });
  step('voice-tasks: only a plain true starts a new chat, other chat kinds and the running-chat cap say why not');
}
