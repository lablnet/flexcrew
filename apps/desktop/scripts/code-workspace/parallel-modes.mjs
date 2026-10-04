import assert from 'node:assert/strict';

/**
 * The `parallel-modes` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function parallelModes(t) {
  const { S, activity, evaluate, openChat, project, setLimits, sleep, step, waitFor } = t;
  // ---- Design, Diagram, Finance and DataHub chats work in the background too -------------------------
  await setLimits({ maxRunningSessions: 3 });
  for (const mode of ['design', 'diagram', 'finance', 'datahub']) {
    await evaluate(`window.agentApi.newSession(${JSON.stringify(mode)})`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode, `The ${mode} chat did not open`);
    // Design chats need their output folder before they can work.
    if (mode === 'design') await evaluate(`window.agentApi.setDesignWorkspace(${JSON.stringify(project)})`);
    const modeChat = (await evaluate('window.agentApi.getState()')).sessionName;
    S.script = [{ hold: `${mode} finished in the background.` }];
    void evaluate(`window.agentApi.sendMessage('long ${mode} task')`);
    await waitFor(async () => (await activity()).running.includes(modeChat), `The ${mode} chat did not start working`);
    await sleep(200);
    await openChat(S.chatB);
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.chatB, `Leaving the ${mode} chat must open the other chat`);
    assert.ok((await activity()).running.includes(modeChat), `The ${mode} chat must keep working in the background`);
    S.releaseHeld();
    await waitFor(async () => (await activity()).finished.includes(modeChat), `The ${mode} chat did not finish in the background`);
    await openChat(modeChat);
    const reopened = await evaluate('window.agentApi.getState()');
    assert.ok(reopened.messages.some(m => String(m.content).includes(`${mode} finished in the background.`)), `The ${mode} chat lost its answer`);
    step(`parallel-modes: a ${mode} chat finishes in the background and keeps its answer`);
  }
  await openChat(S.chatB);

  // Calls name the chat they were made for: one for a chat that is not open is refused, never sent here.
  const before = (await evaluate('window.agentApi.getState()')).messages.length;
  const stale = await evaluate(`window.agentApi.sendMessage('meant for another chat', undefined, undefined, ${JSON.stringify(S.chatA)})`);
  assert.equal(stale.started, false);
  assert.equal(stale.staleChat, true, 'A message written for another chat must be refused');
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, before, 'A refused message must not be added to the open chat');
  assert.equal(await evaluate(`window.agentApi.editMessage('whatever', 'text', ${JSON.stringify(S.chatA)})`), false);
  assert.ok(await evaluate(`window.agentApi.setPermissionMode('ask', ${JSON.stringify(S.chatA)}).then(() => false, e => /no longer open/.test(String(e)))`), 'A mode change for another chat must be refused');
  // Stop addressed to a background chat stops that chat, not the open one.
  await openChat(S.chatA);
  S.script = [{ hold: 'stopped by name' }];
  void evaluate(`window.agentApi.sendMessage('stop me by name')`);
  await waitFor(async () => (await activity()).running.includes(S.chatA), 'Chat A did not start working');
  await sleep(200);
  await openChat(S.chatB);
  await evaluate(`window.agentApi.interrupt(${JSON.stringify(S.chatA)})`);
  await waitFor(async () => !(await activity()).running.includes(S.chatA), 'Stop for a named chat did not end it');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.chatB);
  S.releaseHeld();
  step('parallel-modes: calls name their chat; one for a chat that is not open is refused, Stop reaches the chat it names');
}
