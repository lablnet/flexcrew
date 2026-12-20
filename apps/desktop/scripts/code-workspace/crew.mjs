import assert from 'node:assert/strict';

/**
 * The `crew` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function crew(t) {
  const { S, activity, api, evaluate, idle, ipcMain, openChat, setLimits, sideReplies, sleep, step, waitFor } = t;
  // ---- The Desktop Crew with several chats: the oldest approval it may answer is shown, the rest is counted,
  // a chat that finishes becomes a notice, and the Crew's route can answer a background chat's approval ----
  const presence = () => evaluate('window.agentApi.getVoicePresence()');
  // The Crew window's route, called the way its window would (same checks), without opening that window.
  const crewResolve = (id, choice) => {
    const handler = ipcMain._invokeHandlers?.get('crew:resolve-approval');
    assert.ok(handler, 'crew:resolve-approval is registered');
    return Promise.resolve().then(() => handler({ sender: S.win.webContents, senderFrame: S.win.webContents.mainFrame }, id, choice));
  };
  // Earlier groups leave chats marked finished; opening them clears the marks so only this group's chats count.
  // Opening a finished chat only clears its dot; a chat on a machine an earlier group made up cannot open, and need not.
  for (const name of (await activity()).finished) await openChat(name).catch(() => undefined);
  await openChat(S.codeChat);
  await idle();
  // Two chats work at once here, whatever limit an earlier group left.
  await setLimits({ maxRunningSessions: 8 });
  // The Crew names a chat by its title, and a chat without one by the start of its first message. A new chat is
  // titled by a side request (no tools) after its first message: the first chat gets a title, the second gets an
  // answer that is no title, so it keeps its first message. New chats, because earlier groups' chats have theirs.
  const titleOf = async name => (await api('listSessions')).find(chat => chat.name === name)?.title ?? null;
  sideReplies.length = 0;
  sideReplies.push('First crew chat');
  await api('newSession', 'build', { keepWorkspace: true });
  // Earlier groups may have left Act mode as the default; these chats must ask before running a command.
  const askMode = () => evaluate(`window.agentApi.setPermissionMode('ask')`);
  await askMode();
  const chatOne = (await evaluate('window.agentApi.getState()')).sessionName;
  S.script = [
    { tool: 'run_shell', args: { command: 'echo crew-test-one' } },
    { tool: 'run_shell', args: { command: 'echo crew-test-two' } },
    'First chat finished.',
    'Second chat finished.',
  ];
  void evaluate(`window.agentApi.sendMessage('run the first command')`);
  await waitFor(() => evaluate(`document.body.innerText.includes('crew-test-one')`), 'The first chat did not ask for approval');
  await waitFor(async () => (await titleOf(chatOne)) === 'First crew chat', 'The first chat was not titled');
  sideReplies.push('Not\na title');
  const chatTwo = (await api('newSession', 'build', { keepWorkspace: true })).sessionName;
  assert.ok(chatTwo !== chatOne);
  await askMode();
  void evaluate(`window.agentApi.sendMessage('run the second command')`);
  await waitFor(() => evaluate(`document.body.innerText.includes('crew-test-two')`), 'The second chat did not ask for approval');
  await api('newSession', 'build', { keepWorkspace: true });
  await askMode();
  await waitFor(async () => (await presence()).chats.waiting === 2, 'The Crew did not count two waiting chats');
  let seen = await presence();
  assert.equal(seen.chats.running, 2, 'Both chats are working');
  assert.equal(seen.moreApprovals, 1, 'One approval is shown, the other is only counted');
  assert.equal(seen.pendingApproval.crewCanAnswer, true);
  assert.equal(seen.pendingApproval.chat, 'First crew chat', 'The oldest approval (the first chat\'s) is the one shown, and the Crew names its chat by its title');
  assert.match(seen.pendingApproval.details, /crew-test-one/);
  step('crew: with two waiting chats the oldest answerable approval is shown with its chat, the other is counted');

  // It cannot be answered before the Crew has shown it for a moment; then the route answers the other chat's approval.
  assert.match(await crewResolve(seen.pendingApproval.id, 'once').then(() => '', e => e.message), /read the request/);
  await sleep(900);
  assert.match(await crewResolve(seen.pendingApproval.id, 'always').then(() => '', e => e.message), /allow once or deny/);
  assert.equal(await crewResolve(seen.pendingApproval.id, 'once'), true);
  await waitFor(async () => (await presence()).chats.waiting === 1, 'The answered chat still counts as waiting');
  seen = await presence();
  assert.equal(seen.moreApprovals, 0);
  assert.match(seen.pendingApproval.details, /crew-test-two/, 'The next oldest approval is shown now');
  assert.equal(await titleOf(chatTwo), null, 'An answer that is no title leaves the second chat untitled');
  assert.equal(seen.pendingApproval.chat, 'run the second command', 'A chat without a title is named by the start of its first message');
  await waitFor(async () => /finished/.test((await presence()).notice ?? ''), 'The Crew did not say the first chat finished', 20000).catch(async error => { console.log('presence', JSON.stringify(await presence()), JSON.stringify(await activity()), JSON.stringify(await evaluate('window.agentApi.getSettings().then(s => ({a: s.preferences.crewAnnounceChats, v: s.preferences.voiceAnnounceChats}))'))); throw error; });
  assert.ok((await presence()).notice.includes('First crew chat'), 'The notice names the chat');
  assert.ok((await activity()).finished.includes(chatOne), 'The finished chat is listed for the user');
  step('crew: the Crew answers a background chat\'s approval through its own checked route, then shows the next one and says the first chat finished');

  // Deny is allowed at once; a stale id never reaches a chat.
  const second = (await presence()).pendingApproval;
  assert.match(await crewResolve('no-such-approval', 'deny').then(() => '', e => e.message), /no longer waiting/);
  assert.equal(await crewResolve(second.id, 'deny'), true);
  await waitFor(async () => (await presence()).chats.waiting === 0, 'The denied approval is still waiting');
  await waitFor(async () => (await activity()).running.length === 0, 'The second chat did not end after the denial', 20000);
  step('crew: a stale approval id is refused and deny ends the second chat\'s wait');
  // Leave no "finished" marks or unused side replies behind for the groups after this one.
  sideReplies.length = 0;
  await idle();
  // Opening a finished chat only clears its dot; a chat on a machine an earlier group made up cannot open, and need not.
  for (const name of (await activity()).finished) await openChat(name).catch(() => undefined);
  await openChat(S.codeChat);
}
