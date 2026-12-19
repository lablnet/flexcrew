import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `chat-window` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function chatWindow(t) {
  const { S, BrowserWindow, api, evaluate, openChat, refused, shot, sleep, step, waitFor } = t;
  // ---- A chat in a window of its own: bound to its chat by the host, never by the page -------------
  const chatWindowOf = () => BrowserWindow.getAllWindows().find(window => !window.isDestroyed() && window.webContents.getURL().includes('chatWindow.html'));
  const inWindow = code => chatWindowOf().webContents.executeJavaScript(code);
  // The group needs the kept chat open in the main window; an earlier group may have left another.
  await openChat(S.keptChat);
  assert.match(await refused('openChatWindow', S.keptChat), /open here/, 'The chat the main window has open cannot also get a window');
  assert.match(await refused('openChatWindow', 'no-such-chat'), /not available/, 'A chat that does not exist gets no window');
  await api('openChatWindow', S.forked.sessionName);
  await waitFor(async () => !!chatWindowOf() && await inWindow(`!!document.querySelector('textarea[aria-label="Message to this chat"]:not([disabled])')`).catch(() => false), 'The chat window did not open with a composer', 20000);
  assert.equal(await inWindow('typeof window.agentApi'), 'undefined', 'A chat window has no access to the application API');
  assert.deepEqual(await inWindow('Object.keys(window.chatWindowApi).sort()'), ['approve', 'getState', 'interrupt', 'onEvent', 'openInApp', 'send', 'stage', 'steer', 'withdrawSteer'], 'A chat window can only read, write to, stop and hand back its own chat');
  assert.equal(await inWindow(`window.chatWindowApi.steer('some-id', 'hello')`), false, 'Nothing can be added to a turn when the window\'s chat is idle');
  assert.ok(await inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('write one')`), 'The window shows its chat');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.keptChat, 'The main window keeps its chat');
  // Opening it from the list brings the window forward instead of opening a second copy.
  assert.equal((await api('switchSession', S.forked.sessionName)).sessionName, S.keptChat, 'A chat that has a window is not opened in the main window as well');
  assert.match(await refused('besideOpen', S.forked.sessionName), /own window/, 'Nor beside the open chat');
  S.reply = 'Window reply.';
  S.script = [];
  await inWindow(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the window'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(() => inWindow(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled in the window');
  await inWindow(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
  await waitFor(() => inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Window reply.')`), 'The window did not show the answer', 20000);
  assert.equal((await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'typed in the window'), false, 'The main window did not see what was said in the window');
  // A file chosen in the window is staged for that window's chat only, and goes out with its message.
  const windowFile = await inWindow(`window.chatWindowApi.stage([{ name: 'win.txt', mimeType: 'text/plain', data: ${JSON.stringify(Buffer.from('from the window').toString('base64'))} }])`);
  assert.equal(windowFile.length, 1);
  S.reply = 'Window reply with file.';
  assert.equal(await inWindow(`window.chatWindowApi.send('window file', ${JSON.stringify(windowFile)}).then(result => result.started)`), true);
  await waitFor(() => inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Window reply with file.')`), 'The window did not answer the message with a file', 20000);
  assert.equal(await inWindow(`window.chatWindowApi.getState().then(state => state.messages.some(message => message.content === 'window file' && message.attachments?.some(file => file.name === 'win.txt')))`), true, 'The file is on the message');
  await shot('chat-window');
  if (process.env.FLEXCREW_TEST_SHOTS) {
    chatWindowOf().showInactive();
    chatWindowOf().webContents.invalidate();
    await sleep(500);
    writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'chat-window-own.png'), (await chatWindowOf().webContents.capturePage()).toPNG());
  }
  // Closing the window releases the chat; the main window can then open it, with what was said.
  chatWindowOf().close();
  await waitFor(() => !chatWindowOf(), 'The chat window did not close');
  await api('switchSession', S.forked.sessionName);
  assert.ok((await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'typed in the window'), 'What was said in the window is in the chat');
  await openChat(S.keptChat);
  // "Open in app" hands the chat back: the window closes and the main window opens it.
  await api('openChatWindow', S.forked.sessionName);
  await waitFor(async () => !!chatWindowOf() && await inWindow(`!!document.querySelector('textarea[aria-label="Message to this chat"]')`).catch(() => false), 'The chat window did not open again', 20000);
  await inWindow(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Open in app').click()`);
  await waitFor(async () => !chatWindowOf() && (await evaluate('window.agentApi.getState()')).sessionName === S.forked.sessionName, 'Open in app did not open the chat in the main window', 20000);
  await openChat(S.keptChat);
  step('chat window: a chat works in a window bound to it by the host, the page has no application access, it is not opened twice, and closing or Open in app hands it back');
}
