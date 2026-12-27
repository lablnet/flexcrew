import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

/**
 * The `incognito` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * An incognito Code chat answers like any other, but it is never listed or saved, its agent has no
 * memory tools and cannot write to other chats, and once it is left nothing of it is on disk.
 * `t` carries the harness helpers; `S` is the state groups share.
 */
export default async function incognito(t) {
  const { S, api, evaluate, home, idle, requestTools, shot, step, waitFor } = t;
  const state = () => evaluate('window.agentApi.getState()');
  const ghost = label => `document.querySelector('header.chat-header button[aria-label=${JSON.stringify(label)}]')`;
  const secret = `incognito-secret-${Date.now()}`;
  const locked = new Set();

  // Every file under the test's FlexCrew home whose text contains `text` (logs excluded: they are not chats).
  const filesContaining = text => {
    const found = [];
    const walk = folder => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (statSync(path).size < 50_000_000) {
          // Windows refuses to read a file the running app holds locked (Chromium's LOCK files); those hold no text.
          let bytes;
          try { bytes = readFileSync(path); } catch (error) { if (error.code === 'EBUSY' || error.code === 'EPERM') { locked.add(path); continue; } throw error; }
          if (bytes.includes(text)) found.push(path);
        }
      }
    };
    walk(home);
    return found;
  };

  // ---- A new empty Code chat offers the ghost; it swaps to an incognito chat ---------------------
  await api('newSession', 'build', { keepWorkspace: true });
  await waitFor(() => evaluate(`!!${ghost('Start an incognito chat')}`), 'An empty Code chat does not offer incognito');
  await evaluate(`${ghost('Start an incognito chat')}.click(); true`);
  await waitFor(async () => (await state()).incognito === true, 'The chat did not become incognito');
  const chat = (await state()).sessionName;
  assert.match(await evaluate(`document.querySelector('header.chat-header h2')?.textContent ?? ''`), /Incognito chat/);
  assert.match(await evaluate('document.body.innerText'), /isn’t saved to your history/);
  // An empty incognito chat can be turned back, and on again.
  await evaluate(`${ghost('Turn off incognito')}.click(); true`);
  await waitFor(async () => (await state()).incognito === false, 'Incognito did not turn off');
  await evaluate(`${ghost('Start an incognito chat')}.click(); true`);
  await waitFor(async () => (await state()).incognito === true, 'The chat did not become incognito again');
  const name = (await state()).sessionName;
  assert.notEqual(name, chat, 'Each swap is a new chat');
  await shot('incognito-empty');
  step('incognito: an empty Code chat swaps to an incognito one and back with the ghost button');

  // ---- It answers, but has no memory and cannot write to other chats ------------------------------
  requestTools.length = 0;
  S.script = [`Noted ${secret}.`];
  await evaluate(`window.agentApi.sendMessage(${JSON.stringify(`Remember the word ${secret}.`)})`);
  await idle();
  const after = await state();
  assert.ok(after.messages.some(m => String(m.content).includes(`Noted ${secret}`)), 'The incognito chat did not answer');
  const tools = requestTools.find(names => names.length > 0) ?? [];
  assert.ok(tools.includes('read_file'), `The incognito Code agent lost its normal tools: ${tools.join(', ')}`);
  for (const blocked of ['save_memory', 'read_memory', 'send_session_message', 'start_session']) assert.ok(!tools.includes(blocked), `An incognito chat was given ${blocked}`);
  assert.equal(await evaluate(`${ghost('Turn off incognito')} === null`), true, 'A started incognito chat must not offer to turn it off');
  assert.ok(await evaluate(`[...document.querySelectorAll('header.chat-header span')].some(s => s.textContent.trim() === 'Incognito')`), 'A started incognito chat must say it is incognito');
  assert.equal((await api('listSessions')).some(item => item.name === name), false, 'The incognito chat is listed');
  assert.equal(await evaluate(`[...document.querySelectorAll('aside *')].some(e => e.textContent.includes(${JSON.stringify(secret)}))`), false, 'The incognito chat shows in the chat list');
  // A fork would be a saved copy, so the reply offers none and the host refuses one.
  assert.ok(await evaluate(`!!document.querySelector('button[aria-label="Ask in side chat"]')`), 'The reply has no actions');
  assert.equal(await evaluate(`document.querySelector('button[aria-label="Fork from this reply"]') === null`), true, 'An incognito reply offers Fork');
  assert.equal((await api('forkChat', name)).ok, false, 'An incognito chat was forked');
  await shot('incognito-answered');
  step('incognito: it answers, is not listed, and gets no memory tools or tools that write to other chats');

  // ---- Once left, nothing of it is on disk --------------------------------------------------------
  await api('newSession', 'build', { keepWorkspace: true });
  await waitFor(async () => (await state()).incognito === false, 'Leaving did not open a normal chat');
  await waitFor(() => filesContaining(secret).length === 0, `Incognito text was saved: ${filesContaining(secret).join(', ')}`, 5000);
  assert.equal(filesContaining(name).filter(file => !/[\\/]logs?[\\/]|\.log$/.test(file)).length, 0, `The incognito chat's name was saved: ${filesContaining(name).join(', ')}`);
  // Unreadable files may only be lock files, or databases Chromium holds open in the app's own browser
  // profile (cookies and the like of pages earlier checks opened); anywhere else a locked file could hide text.
  const browserProfile = join(home, 'electron');
  for (const file of locked) assert.ok(statSync(file).size < 1024 || file.startsWith(browserProfile), `Could not read ${file} to check it`);
  step(`incognito: once left, neither its words nor its name are anywhere under the FlexCrew home (${locked.size} lock files skipped)`);
}
