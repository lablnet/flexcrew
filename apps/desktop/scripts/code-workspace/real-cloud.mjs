import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `real-cloud` group: the desktop app against the REAL server and web app (local Supabase), not the in-memory
 * cloud of the `sync` group. Opt-in: it runs only when these are set, otherwise it skips itself.
 *
 *   FLEXCREW_TEST_REAL_API     the server, e.g. http://localhost:8080
 *   FLEXCREW_TEST_REAL_WEB     the web app, e.g. http://localhost:5173
 *   FLEXCREW_TEST_EMAIL / FLEXCREW_TEST_PASSWORD / FLEXCREW_TEST_ANON   a local test account and the local anon key
 *   FLEXCREW_TEST_HANDOFF      a folder shared with whoever drives the browser
 *
 * The browser half of sign-in is done by a person or a browser tool, not by this script: the group writes the address
 * the app opened to `<handoff>/url.txt`, then waits for the `flexcrew://auth/callback?…` link in `<handoff>/callback.txt`.
 */
export default async function realCloud(t) {
  const { api, evaluate, idle, openLink, step, waitFor } = t;
  const apiUrl = process.env.FLEXCREW_TEST_REAL_API;
  const webUrl = process.env.FLEXCREW_TEST_REAL_WEB;
  const folder = process.env.FLEXCREW_TEST_HANDOFF;
  if (!apiUrl || !webUrl || !folder) { console.log('  - real-cloud: skipped (set FLEXCREW_TEST_REAL_API, _REAL_WEB and _HANDOFF)'); return; }
  const { shell } = await import('electron');
  const email = process.env.FLEXCREW_TEST_EMAIL;
  const say = async text => { await evaluate(`window.agentApi.sendMessage(${JSON.stringify(text)})`); await idle(); };

  // A second login of the same test account, used only to look at what the server holds.
  const login = await fetch(`${process.env.FLEXCREW_TEST_SUPABASE ?? 'http://127.0.0.1:54421'}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: process.env.FLEXCREW_TEST_ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: process.env.FLEXCREW_TEST_PASSWORD }),
  }).then(r => r.json());
  assert.ok(login.access_token, 'The local test account must exist');
  const server = async (path, init = {}) => {
    const response = await fetch(`${apiUrl}${path}`, { ...init, headers: { authorization: `Bearer ${login.access_token}`, 'content-type': 'application/json', ...init.headers } });
    assert.ok(response.ok, `${init.method ?? 'GET'} ${path} -> ${response.status} ${await response.clone().text()}`);
    return response.json();
  };

  // ---- Browser sign-in against the real web page and the real token exchange ------------------------
  let account = await api('accountState');
  assert.ok(account.configured && !account.signedIn);
  const original = shell.openExternal;
  let opened;
  shell.openExternal = async url => { opened = url; writeFileSync(join(folder, 'url.txt'), url); };
  try {
    account = await api('accountSignIn');
    assert.ok(account.waiting && opened, 'The app must open the browser');
    assert.equal(new URL(opened).origin, new URL(webUrl).origin);
    assert.equal(new URL(opened).pathname, '/desktop/connect');
    console.log('  … waiting for the browser half (callback.txt)');
    await waitFor(() => existsSync(join(folder, 'callback.txt')), 'No callback link was handed over', 600_000);
    const link = readFileSync(join(folder, 'callback.txt'), 'utf8').trim();
    assert.ok(link.startsWith('flexcrew://auth/callback?'), 'The browser must hand back a flexcrew:// link');
    assert.equal(new URL(link).searchParams.get('state'), new URL(opened).searchParams.get('state'));
    await openLink(link);
    await waitFor(async () => (await api('accountState')).signedIn, `The real server did not sign the app in: ${JSON.stringify(await api('accountState'))}`, 20_000);
    assert.equal((await api('accountState')).email, email);
  } finally { shell.openExternal = original; }
  step('real-cloud: browser sign-in against the real web page and server signs the desktop in');

  // ---- A plain chat uploads to the real server ---------------------------------------------------------
  await api('newSession', 'chat');
  t.S.reply = 'A reply for the real cloud';
  const plain = (await evaluate('window.agentApi.getState()')).sessionName;
  await say('hello real cloud');
  const listed = () => server('/api/sync/chats').then(r => r.chats.find(c => c.syncKey === plain));
  await waitFor(async () => (await listed())?.tailClientId, 'The chat was not uploaded to the real server', 20_000);
  const chat = await listed();
  const words = (await server(`/api/sync/chats/${chat.id}/messages`)).messages.map(m => [m.role, m.content]);
  assert.deepEqual(words, [['user', 'hello real cloud'], ['assistant', 'A reply for the real cloud']]);
  assert.equal(chat.origin, 'desktop');
  assert.equal(chat.leaseOwner, null, 'The lease is released after the upload');
  step('real-cloud: a plain chat uploads its words to the real server and releases the lease');

  // ---- A chat that exists on the web arrives here ------------------------------------------------------
  await server('/api/chats/import', { method: 'POST', body: JSON.stringify({ conversations: [{ title: 'Real web chat', messages: [{ role: 'user', content: 'asked on the web' }, { role: 'assistant', content: 'answered on the web' }] }] }) });
  await api('chatSyncRetry', plain); // a sync round
  await waitFor(async () => (await api('listSessions')).some(c => c.title === 'Real web chat'), 'The web chat did not arrive', 90_000);
  step('real-cloud: a chat made on the web arrives on the desktop through the real server');

  // ---- Sign out -------------------------------------------------------------------------------------
  await api('accountSignOut');
  assert.equal((await api('accountState')).signedIn, false);
  step('real-cloud: signing out');
}
