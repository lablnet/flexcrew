import assert from 'node:assert/strict';

/**
 * The `sync` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (`S.cloud` is the fake cloud, see fixtures/fake-cloud.mjs).
 *
 * Sign-in through the browser round trip, a chat started on the web arriving here, a plain chat uploading, a Code
 * chat staying on the device until the user turns sync on, a lease held elsewhere, a diverged chat and the way out,
 * and signing out keeping the local copies.
 */
export default async function sync(t) {
  const { S, api, evaluate, idle, openLink, showCodeChat, sleep, step, waitFor } = t;
  const { shell } = await import('electron');
  const cloud = S.cloud;
  const created = [];
  const info = name => api('chatSyncInfo', name);
  const say = async text => { await evaluate(`window.agentApi.sendMessage(${JSON.stringify(text)})`); await idle(); };
  const roles = chat => chat.messages.map(m => m.role);
  const texts = chat => chat.messages.map(m => m.content);
  const stateOf = () => api('accountState');

  // ---- Signed out: nothing syncs --------------------------------------------------------------------
  let account = await stateOf();
  assert.ok(account.configured, 'The test app must know a cloud address');
  assert.equal(account.signedIn, false);
  const webChat = cloud.addWebChat('From the web', [['user', 'hello from the web'], ['assistant', 'hi, this was written on the web'], ['tool', 'web-only tool step']]);
  const laptop = cloud.addDesktopChat('Started on the laptop', 'chat-laptop-1', [['user', 'asked on the laptop'], ['assistant', 'answered on the laptop']]);
  assert.equal((await info(S.codeChat)).place, 'unavailable', 'Signed out, no chat may sync');
  step('sync: signed out, chats are not offered for sync');

  // ---- Sign in through the browser ----------------------------------------------------------------
  const opened = [];
  const original = shell.openExternal;
  shell.openExternal = async url => { opened.push(url); };
  try {
    account = await api('accountSignIn');
    assert.ok(account.waiting, 'Starting sign-in must wait for the browser');
    assert.equal(opened.length, 1);
    const address = new URL(opened[0]);
    assert.equal(address.pathname, '/desktop/connect');
    assert.ok(address.searchParams.get('challenge') && address.searchParams.get('state'), 'The browser gets a challenge and a state, never the secret');
    await openLink('flexcrew://auth/callback?code=stolen-code-0123456789&state=not-the-state-0123456789');
    assert.equal((await stateOf()).signedIn, false, 'A callback with another state must not sign anyone in');
    await openLink(`flexcrew://auth/callback?code=one-time-code-0123456789&state=${address.searchParams.get('state')}`);
    await waitFor(async () => (await stateOf()).signedIn, `The browser callback did not sign the app in: ${JSON.stringify(await stateOf())} ${cloud.log.join(', ')}`);
    assert.equal((await stateOf()).email, 'sync-test@example.com');
  } finally { shell.openExternal = original; }
  step('sync: sign-in round trip through the browser; a callback with the wrong state is ignored');

  // ---- A chat started on the web arrives here ------------------------------------------------------
  await waitFor(async () => (await api('listSessions')).some(chat => chat.title === 'From the web'), 'The web chat was not created on this computer', 15000);
  const arrived = (await api('listSessions')).find(chat => chat.title === 'From the web');
  created.push(arrived.name);
  assert.ok(arrived.name.startsWith('chat-cloud-'));
  await showArrived(arrived.name);
  step('sync: a plain chat started on the web is created here with its words only');
  async function showArrived(name) {
    await api('setMode', 'chat');
    const state = await api('switchSession', name);
    assert.deepEqual(state.messages.map(m => [m.role, String(m.content)]), [['user', 'hello from the web'], ['assistant', 'hi, this was written on the web']], 'Only user and assistant words come down');
    assert.equal((await info(name)).status, 'synced');
    assert.equal(webChat.messages.length, 3, 'Downloading never changes the cloud');
  }

  // ---- A chat another computer saved arrives under the same name ------------------------------------------
  await waitFor(async () => (await api('listSessions')).some(chat => chat.name === 'chat-laptop-1'), 'The other computer\'s chat was not created here', 15000);
  created.push('chat-laptop-1');
  await api('setMode', 'chat');
  const fromLaptop = await api('switchSession', 'chat-laptop-1');
  assert.deepEqual(fromLaptop.messages.map(m => [m.role, String(m.content)]), [['user', 'asked on the laptop'], ['assistant', 'answered on the laptop']]);
  assert.deepEqual(await info('chat-laptop-1'), { place: 'cloud', status: 'synced', canChoose: true });
  S.reply = 'answered here too';
  await say('continuing on the desktop');
  await api('chatSyncRetry', 'chat-laptop-1');
  assert.deepEqual(texts(laptop).slice(2), ['continuing on the desktop', 'answered here too'], 'The chat continues from the other computer\'s last message');
  assert.equal(cloud.chats.size >= 1 && [...cloud.chats.values()].filter(c => c.syncKey === 'chat-laptop-1').length, 1, 'It stays one cloud chat');
  step('sync: a chat saved on another computer arrives under its own name, and continues in the same cloud chat');

  // ---- A plain chat uploads after a turn -----------------------------------------------------------
  await api('newSession', 'chat');
  S.reply = 'A reply for the cloud';
  const plain = (await evaluate('window.agentApi.getState()')).sessionName;
  created.push(plain);
  assert.equal((await info(plain)).place, 'cloud', 'Plain Chat lives in the cloud once signed in');
  await say('hello cloud');
  await waitFor(() => cloud.byKey(plain)?.messages.length === 2, 'The plain chat was not uploaded after its turn', 15000);
  assert.deepEqual(roles(cloud.byKey(plain)), ['user', 'assistant']);
  assert.deepEqual(texts(cloud.byKey(plain)), ['hello cloud', 'A reply for the cloud']);
  assert.equal(cloud.byKey(plain).owner, null, 'The lease is released after the upload');
  step('sync: a plain chat uploads its user and assistant text after a turn and releases the lease');

  // ---- Messages from the web reach a chat that is open here -----------------------------------------
  cloud.addMessage(cloud.byKey(plain), 'user', 'a question typed on the web');
  cloud.addMessage(cloud.byKey(plain), 'assistant', 'and its answer from the web');
  await api('chatSyncRetry', plain);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content) === 'and its answer from the web'), 'Web messages did not appear in the open chat');
  const shown = (await evaluate('window.agentApi.getState()')).messages.filter(m => m.role === 'user' || m.role === 'assistant').map(m => String(m.content));
  assert.deepEqual(shown, ['hello cloud', 'A reply for the cloud', 'a question typed on the web', 'and its answer from the web']);
  assert.equal(cloud.byKey(plain).messages.length, 4, 'What came down is not uploaded back');
  S.reply = 'Reply after the web messages';
  await say('and a follow-up here');
  await api('chatSyncRetry', plain);
  assert.deepEqual(texts(cloud.byKey(plain)).slice(4), ['and a follow-up here', 'Reply after the web messages'], 'The chat continues after the web messages and uploads only what was written here');
  step('sync: messages written on the web appear in the chat while it is open, and the chat continues from them');

  // ---- A Code chat stays on the device until the user opts in --------------------------------------
  await showCodeChat(S.codeChat);
  assert.equal((await info(S.codeChat)).place, 'device');
  assert.equal((await info(S.codeChat)).canChoose, true, 'The switch is offered for a Code chat');
  S.script = []; S.reply = 'Code reply';
  await say('write the code');
  await sleep(3000);
  assert.equal(cloud.byKey(S.codeChat), undefined, 'A Code chat must not leave the device unasked');
  const preview = await api('chatSyncPreview', S.codeChat);
  assert.ok(preview.messageCount >= 2, 'The confirmation can say how much will upload');
  step('sync: a Code chat stays on the device, and the switch offers to upload it');

  assert.equal((await api('setChatSyncChoice', S.codeChat, 'cloud')).place, 'cloud');
  await waitFor(() => cloud.byKey(S.codeChat)?.messages.length >= 2, 'Turning sync on did not upload the chat', 15000);
  assert.ok(roles(cloud.byKey(S.codeChat)).every(role => role === 'user' || role === 'assistant'), 'Only words are uploaded: no tool calls or results');
  await waitFor(async () => (await info(S.codeChat)).status === 'synced', 'The chat did not show as synced');
  step('sync: turning sync on uploads the chat, words only');

  // ---- Another device holds the chat -----------------------------------------------------------------
  const before = cloud.byKey(S.codeChat).messages.length;
  cloud.holdLease(cloud.byKey(S.codeChat), 'web-composer');
  await say('one more thing');
  const held = await api('chatSyncRetry', S.codeChat);
  assert.equal(held.status, 'held-elsewhere', 'A lease held by another device must not be overwritten');
  assert.equal(cloud.byKey(S.codeChat).messages.length, before);
  const taken = await api('chatSyncTakeOver', S.codeChat);
  assert.equal(taken.status, 'synced', 'Continue here takes the chat over');
  assert.equal(cloud.byKey(S.codeChat).messages.length, before + 2);
  step('sync: a chat held by another device waits, and "Continue here" takes it over');

  // ---- A diverged chat and the way out ---------------------------------------------------------------
  const first = (await evaluate('window.agentApi.getState()')).messages.find(m => m.role === 'user');
  assert.ok(first?.sourceId, 'The first user message can be edited');
  S.reply = 'Edited reply';
  await evaluate(`window.agentApi.editMessage(${JSON.stringify(first.sourceId)}, 'write different code')`);
  await idle();
  const diverged = await api('chatSyncRetry', S.codeChat);
  assert.equal(diverged.status, 'needs-resync', 'Editing the first message leaves the cloud copy behind');
  const frozen = cloud.byKey(S.codeChat).messages.length;
  await api('chatSyncRetry', S.codeChat);
  assert.equal(cloud.byKey(S.codeChat).messages.length, frozen, 'A diverged chat uploads nothing');
  const resynced = await api('chatSyncResync', S.codeChat, 'new-copy');
  assert.equal(resynced.status, 'synced');
  const copy = [...cloud.chats.values()].find(c => c.syncKey?.startsWith(`${S.codeChat}~`));
  assert.ok(copy, 'A new cloud copy exists');
  assert.equal(texts(copy)[0], 'write different code');
  assert.ok(cloud.byKey(S.codeChat), 'The old cloud chat is left as it was');
  step('sync: an edited chat stops syncing, and "save as a new cloud chat" uploads this version beside the old one');

  // ---- Turning it off, and signing out ------------------------------------------------------------------
  assert.equal((await api('setChatSyncChoice', S.codeChat, 'device', { deleteCloudCopy: true })).place, 'device');
  // The chat now lives in the new copy; that is the one deleted. The old cloud chat the user chose to keep stays.
  await waitFor(() => !cloud.chats.has(copy.id), 'The cloud copy was not deleted', 8000);
  assert.ok(cloud.byKey(S.codeChat), 'The older cloud chat is not touched');
  const messagesHere = (await evaluate('window.agentApi.getState()')).messages.length;
  assert.ok(messagesHere >= 2, 'Turning sync off keeps the chat here');
  step('sync: turning sync off and deleting the cloud copy keeps the local chat');

  await api('accountSignOut');
  assert.equal((await stateOf()).signedIn, false);
  assert.equal((await info(plain)).place, 'unavailable', 'Signed out, chats are no longer synced');
  await api('switchSession', plain);
  assert.ok((await evaluate('window.agentApi.getState()')).messages.length >= 2, 'A signed-out chat stays readable on this computer');
  step('sync: signing out keeps every local chat readable');

  // Leave the app as the other groups expect it: no chats of ours behind.
  await showCodeChat(S.codeChat);
  for (const name of created) await api('deleteSession', name).catch(() => undefined);
}
