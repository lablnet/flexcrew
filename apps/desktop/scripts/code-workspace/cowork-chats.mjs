import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync } from 'node:fs';
import { basename, join } from 'node:path';

/**
 * The `cowork-chats` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function coworkChats(t) {
  const { S, BrowserWindow, api, evaluate, home, idle, openChat, refused, shot, step, waitFor } = t;
  // ---- A Cowork chat can be typed into beside another Cowork chat and in a window of its own ----------
  // The project folder is allowed up front (the question cannot be shown by a second host).
  const core = await import('@flexcrew/core');
  const coworkFolder = realpathSync(mkdtempSync(join(home, 'cowork-')));
  core.grantCoworkFolderAccess(coworkFolder, true);
  await api('setCoworkWorkspace', coworkFolder);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'cowork', 'A Cowork chat did not open');
  S.reply = 'Cowork reply in chat one.';
  S.script = [];
  await evaluate(`window.agentApi.sendMessage('first cowork chat')`);
  await idle();
  const coworkA = (await evaluate('window.agentApi.getState()')).sessionName;
  await evaluate(`window.agentApi.newSession('cowork', { keepWorkspace: true })`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName !== coworkA, 'A second Cowork chat did not open');
  const coworkB = (await evaluate('window.agentApi.getState()')).sessionName;
  S.reply = 'Cowork reply in chat two.';
  await evaluate(`window.agentApi.sendMessage('second cowork chat')`);
  await idle();
  await openChat(coworkA);
  // The chat list names the folder both chats work in, with the two chats under it.
  await waitFor(() => evaluate(`document.querySelector('section[aria-label=${JSON.stringify(basename(coworkFolder))}]')?.querySelectorAll('li').length === 2`), 'The Cowork chat list did not list both chats under the folder they work in');
  assert.equal(await evaluate(`document.querySelector('[data-chat-list-header] [data-project-name]').textContent`), 'All projects', 'Every project is listed by default');
  await shot('chat-list-cowork');
  // The list offers the other Cowork chat as writable.
  const views = await api('chatViewList');
  assert.equal(views.find(view => view.name === coworkB)?.writable, true, 'Another Cowork chat can be written to beside this one');
  // Beside: its own host, its own state, and nothing process-wide changes.
  const beside = await api('besideOpen', coworkB);
  assert.equal(beside.sessionName, coworkB);
  assert.equal(beside.agentMode, 'cowork');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, coworkA, 'The open chat stays open');
  S.reply = 'Typed beside.';
  const sent = await api('besideSend', coworkB, 'typed beside the open chat');
  assert.equal(sent.started, true, 'A Cowork chat beside can start a turn');
  await waitFor(async () => (await api('besideState', coworkB)).messages.some(message => String(message.content).includes('Typed beside.')), 'The chat beside did not answer', 30000);
  const openState = await evaluate('window.agentApi.getState()');
  assert.equal(openState.messages.some(message => message.content === 'typed beside the open chat'), false, 'The open chat did not receive what was typed beside it');
  assert.equal(openState.coworkWorkspaceFolder, coworkFolder, 'The Cowork folder stays what it was');
  await api('besideClose');
  step('cowork chats: a Cowork chat beside another one is written to through its own host and changes nothing in the open chat');

  // In a window of its own.
  const chatWindowOf = () => BrowserWindow.getAllWindows().find(window => !window.isDestroyed() && window.webContents.getURL().includes('chatWindow.html'));
  const inWindow = code => chatWindowOf().webContents.executeJavaScript(code);
  await api('openChatWindow', coworkB);
  await waitFor(async () => !!chatWindowOf() && await inWindow(`!!document.querySelector('textarea[aria-label="Message to this chat"]:not([disabled])')`).catch(() => false), 'The Cowork chat window did not open', 20000);
  assert.ok(await inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Typed beside.')`), 'The window shows the chat, with what was said beside');
  S.reply = 'Window reply from Cowork.';
  await inWindow(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the cowork window'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(() => inWindow(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled in the Cowork window');
  await inWindow(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
  await waitFor(() => inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Window reply from Cowork.')`), 'The Cowork window did not show the answer', 30000);
  chatWindowOf().close();
  await waitFor(() => !chatWindowOf(), 'The Cowork chat window did not close');
  // A different kind of chat is refused beside, and a Cowork project folder that was never allowed is refused (not asked).
  assert.match(await refused('besideOpen', S.codeChat), /Code chat beside a Code chat, or a Cowork chat beside a Cowork chat/, 'A Code chat cannot be written to beside a Cowork chat');
  await openChat(S.codeChat);
  step('cowork chats: a Cowork chat works in a window of its own, and mixing kinds is refused');
}
