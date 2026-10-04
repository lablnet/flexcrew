import assert from 'node:assert/strict';

/**
 * The `dock` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function dock(t) {
  const { S, BrowserWindow, api, clipboard, dockExists, dockKey, docked, endpoint, evaluate, openChat, refused, setDock, shot, sleep, step, waitFor } = t;
  // ---- Dock: Changes and Timeline beside the chat, remembered per chat ---------------------------
  assert.equal(await dockExists(), false, 'No dock until a pane is docked');
  await evaluate(`document.querySelector('button[aria-label="Changes"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Dock beside chat"]')`), 'The Changes dialog did not offer Dock');
  await evaluate(`document.querySelector('button[aria-label="Dock beside chat"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Changes"][data-docked="true"]')`), 'Changes did not dock beside the chat');
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"][aria-label="Changes"]')`), false, 'A docked pane is not also a dialog');
  assert.ok(await evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] nav[aria-label="Changed files"] button')`), 'The docked pane lists the changed files');
  assert.deepEqual(JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root.panes, ['changes'], 'The dock is remembered for this chat');
  await shot('dock-changes');
  // Another chat has its own (empty) dock; coming back restores this one, here with a second pane as a tab.
  await openChat(S.forked.sessionName);
  await waitFor(async () => !(await dockExists()), 'Another chat must not show this chat\'s dock');
  await evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['changes', 'timeline'], active: 'timeline' } }))`);
  await openChat(S.keptChat);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Timeline"][data-docked="true"]')`), 'The saved dock did not come back with the Timeline');
  assert.equal(await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] .dv-tab').length`), 2, 'Both panes are tabs of the dock');
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] ol[aria-label="Turns"] li')`), 'The docked Timeline did not list turns');
  // A turn that changed files can be copied as a patch.
  const turnCount = await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] ol[aria-label="Turns"] li button').length`);
  clipboard.writeText('');
  for (let index = 0; index < turnCount && !clipboard.readText().includes('+++ b/'); index += 1) {
    await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] ol[aria-label="Turns"] li button')[${index}]?.click()`);
    await sleep(400);
    S.win.show(); S.win.focus(); S.win.webContents.focus();
    await S.win.webContents.executeJavaScript(`[...document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Timeline"] button')].find(b => b.textContent.trim() === 'Copy patch')?.click()`, true);
    await sleep(300);
  }
  assert.ok(clipboard.readText().includes('+++ b/'), 'Copy patch in the Timeline did not copy a turn\'s changes');
  await shot('dock-tabs');
  // Closing the panes empties the dock and forgets the layout.
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Timeline"] button[aria-label^="Close"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Changes"]') && !document.querySelector('section[aria-label="Timeline"]')`), 'Closing the Timeline must leave Changes docked');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close changes"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the last pane must remove the dock');
  assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`), null, 'An empty dock is not kept');
  // Terminal and the file viewer dock the same way; the terminal leaves its drawer while docked.
  await evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['terminal'], active: 'terminal' } }))`);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Terminal'), 'The Terminal pane did not dock');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="New terminal tab"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Terminal"] [role="tab"]')`), 'A terminal tab did not open in the docked pane');
  assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Terminal"]').length`), 1, 'A docked terminal is not also a drawer');
  await shot('dock-terminal');
  await evaluate(`document.querySelector('button[aria-label="Close terminal pane"]').click()`);
  await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"]') && !!document.querySelector('section[aria-label="Terminal"]:not([data-docked])')`), 'Closing the pane must give the terminal back to the drawer');
  await evaluate(`document.querySelector('button[aria-label="Dock terminal beside chat"]').click()`);
  await waitFor(() => docked('Terminal'), 'The drawer\'s Dock button did not dock the terminal');
  await evaluate(`document.querySelector('button[aria-label="Close terminal pane"]').click()`);
  await evaluate(`document.querySelector('button[aria-label="Hide terminal"]')?.click()`);
  // File: open one from the chat, dock it, and it shows the file inside the dock.
  await evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['files'], active: 'files' } }))`);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('File'), 'The File pane did not dock');
  assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="File"]').textContent.includes('No file open')`), 'An empty File pane says so');
  await evaluate(`Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().endsWith('Open')).pop().click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="File"] .monaco-editor .view-line')`), 'The file did not open in the docked pane');
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'A docked file is not also a dialog');
  await shot('dock-file');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close viewer"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the file must remove the dock');
  // Plan lists the agent's steps; Browser is the chat's one browser, docked instead of in the side panel.
  await setDock(['plan']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Plan'), 'The Plan pane did not dock');
  assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Plan"]').textContent.includes('No active plan')`), 'An empty Plan says so');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the Plan must remove the dock');
  // Docking the browser from the side panel moves it: one browser on screen, in the dock.
  if (await evaluate(`!!document.querySelector('button[aria-label="Open sidebar"]')`)) await evaluate(`document.querySelector('button[aria-label="Open sidebar"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Open browser"]')`), 'The side panel offers no browser button');
  await evaluate(`document.querySelector('button[aria-label="Open browser"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Dock browser beside chat"]')`), 'The side-panel browser has no Dock button');
  assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Browser"]').length`), 1, 'One browser in the side panel');
  await evaluate(`document.querySelector('button[aria-label="Dock browser beside chat"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Browser"]')`), 'The browser did not dock');
  assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Browser"]').length`), 1, 'A docked browser is not also in the side panel');
  await shot('dock-browser');
  // Behind another tab the page must be hidden, not squeezed to nothing; in front it is attached again.
  await setDock(['plan', 'browser']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Plan'), 'The Plan did not come back in front of the browser tab');
  assert.equal(await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] .dv-tab').length`), 2, 'Plan and Browser are tabs');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Browser"]')`), 'Closing the Plan must show the browser');
  // The page can leave the pane for a window of its own (the host moves the native page) and come back.
  await api('dataHubBrowserOpen', S.keptChat, `${endpoint.replace(/\/v1\/?$/, '')}/`);
  const browserWindows = () => BrowserWindow.getAllWindows().filter(window => !window.isDestroyed() && window.getTitle().includes('FlexCrew Popout'));
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out browser"]')`), 'The browser pane did not offer a window of its own');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out browser"]').click()`);
  await waitFor(async () => (await api('dataHubBrowserState', S.keptChat)).poppedOut === true && browserWindows().length === 1, 'The page did not move to its own window');
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Dock browser back"]')`), 'The pane did not offer to put the page back');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Dock browser back"]').click()`);
  await waitFor(async () => (await api('dataHubBrowserState', S.keptChat)).poppedOut !== true && browserWindows().length === 0, 'The page did not come back to the pane');
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out browser"]')`), 'The pane did not go back to offering a window');
  step('dock: the browser page moves to a window of its own from the pane and back');
  await evaluate(`document.querySelector('button[aria-label="Close browser pane"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the browser pane must remove the dock');
  assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Browser"]').length`), 0, 'The closed browser pane is not drawn again in the side panel');
  // Several files as tabs in the File pane: each keeps its own editor, the one in front shows.
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  S.reply = 'Wrote tabs.';
  S.script = [{ tool: 'write_file', args: { path: 'tabs-two.txt', content: 'second file' } }, 'Wrote tabs.'];
  await evaluate(`window.agentApi.sendMessage('write the second file')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The tabs turn did not end', 20000);
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  await setDock(['files']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('File'), 'The File pane did not dock for the tabs check');
  // The chat's file cards each end in an Open button: the last is tabs-two.txt, the first tl.txt.
  const openCard = from => evaluate(`(() => { const buttons = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().endsWith('Open') && !b.closest('aside[aria-label="Docked panes"]')); const button = buttons.at(${from}); if (!button) return false; button.click(); return true; })()`);
  const tabCount = () => evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Open files"] [role="tab"]').length`);
  const tabNames = () => evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Open files"] [role="tab"]')).map(tab => tab.textContent.trim() + (tab.getAttribute('aria-selected') === 'true' ? '*' : ''))`);
  assert.equal(await openCard(-1), true, 'A chat card opens tabs-two.txt');
  await waitFor(async () => (await tabCount()) === 1, 'The first file did not open as a tab');
  assert.equal(await openCard(0), true, 'A chat card opens tl.txt');
  await waitFor(async () => (await tabCount()) === 2, 'The second file did not open as a second tab');
  assert.equal(await openCard(0), true);
  await sleep(300);
  assert.equal(await tabCount(), 2, 'Opening an open file again does not add a tab');
  assert.deepEqual(await tabNames(), ['tabs-two.txt', 'tl.txt*'], 'The file opened last is in front');
  await waitFor(() => evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] .monaco-editor .view-line')).some(line => line.offsetParent !== null && line.textContent.includes('two'))`), 'The front tab did not show its file', 15000);
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Open files"] [role="tab"]').click()`);
  assert.deepEqual(await tabNames(), ['tabs-two.txt*', 'tl.txt'], 'A tab can be brought to the front');
  await waitFor(() => evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] .monaco-editor .view-line')).some(line => line.offsetParent !== null && line.textContent.includes('second'))`), 'The other tab did not show its file', 15000);
  await shot('dock-file-tabs');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close tabs-two.txt"]').click()`);
  await waitFor(async () => (await tabCount()) === 1, 'Closing a tab did not close it');
  assert.deepEqual(await tabNames(), ['tl.txt*'], 'Closing the front tab brings another forward');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close tl.txt"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the last tab closes the pane');

  // Another chat beside this one: read only, same kind of chat, bounded text.
  const offered = await api('chatViewList');
  assert.ok(offered.some(chat => chat.name === S.forked.sessionName), 'A chat of the same kind is offered');
  assert.equal(offered.some(chat => chat.name === S.keptChat), false, 'The open chat is not offered beside itself');
  const viewed = await api('chatViewRead', S.forked.sessionName);
  assert.ok(viewed.messages.some(message => message.role === 'user' && message.text === 'write one'), 'The chat beside shows its messages');
  assert.equal(await api('chatViewRead', 'no-such-chat'), null, 'A chat that is not offered reads as missing');
  assert.equal(await api('chatViewRead', S.keptChat), null, 'The open chat is not readable through the side view');
  await evaluate(`localStorage.setItem(${JSON.stringify('flexcrew.chatview.v1.' + S.keptChat)}, ${JSON.stringify(S.forked.sessionName)})`);
  await setDock(['chat']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Chat beside'), 'The Chat pane did not dock');
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]')?.textContent.includes('write one')`), 'The chat beside did not show its messages');
  assert.equal(await evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Chat beside"] textarea')`), true, 'A Code chat beside a Code chat has a composer');
  await shot('dock-chat-beside');
  await evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] button')).find(b => b.textContent.trim() === 'Open').click()`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === S.forked.sessionName, 'Open did not open the chat shown beside');
  assert.equal(await api('besideState', S.forked.sessionName), null, 'The chat opened from the pane is no longer beside');
  await openChat(S.keptChat);
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close chat pane"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the chat pane must remove the dock');
  // A Code chat beside the open one is written to through its own host: nothing reaches the open chat.
  assert.equal(offered.find(chat => chat.name === S.forked.sessionName)?.writable, true, 'A Code chat beside a Code chat can be written to');
  assert.match(await refused('besideSend', S.forked.sessionName, 'too early'), /not shown beside/, 'Nothing can be sent to a chat that is not beside');
  assert.match(await refused('besideOpen', S.keptChat), /already open/, 'The open chat cannot be put beside itself');
  assert.match(await refused('besideOpen', 'no-such-chat'), /not available|Only Code/, 'A chat that does not exist is refused');
  const besideState = await api('besideOpen', S.forked.sessionName);
  assert.equal(besideState.sessionName, S.forked.sessionName);
  assert.ok(besideState.messages.some(message => message.role === 'user' && message.content === 'write one'), 'The chat beside is loaded from its own history');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.keptChat, 'The open chat stays open');
  assert.equal((await evaluate('window.agentApi.getState()')).worktree?.path, S.sourceDir, 'The open chat keeps its own folder');
  await evaluate(`window.__besideEvents = []; window.__besideOff = window.agentApi.onBesideEvent(event => window.__besideEvents.push(event.channel + ':' + event.sessionName)); true`);
  S.reply = 'Beside reply one.';
  S.script = [];
  assert.deepEqual(await api('besideSend', S.forked.sessionName, 'hello beside').then(result => result.started), true);
  await waitFor(async () => (await api('besideState', S.forked.sessionName)).messages.some(message => message.content?.includes?.('Beside reply one.')), 'The chat beside did not answer');
  const besideEvents = await evaluate('window.__besideEvents');
  assert.ok(besideEvents.includes(`agent:turn-end:${S.forked.sessionName}`), 'The chat beside streams its own events, tagged with its name');
  const openMessages = (await evaluate('window.agentApi.getState()')).messages;
  assert.equal(openMessages.some(message => message.content === 'hello beside' || message.content?.includes?.('Beside reply one.')), false, 'The open chat did not see the message');
  // A file staged for the chat beside goes out with its message; a file staged for another chat is refused.
  const besideFile = await api('stageAttachmentBlobs', S.forked.sessionName, [{ name: 'note.txt', mimeType: 'text/plain', data: Buffer.from('attached beside').toString('base64') }]);
  assert.equal(besideFile.length, 1);
  const otherFile = await api('stageAttachmentBlobs', S.keptChat, [{ name: 'other.txt', mimeType: 'text/plain', data: Buffer.from('not for you').toString('base64') }]);
  assert.match(await refused('besideSend', S.forked.sessionName, 'with a file', otherFile), /not staged for this chat/, 'A file staged for another chat is refused');
  S.reply = 'Beside reply with file.';
  assert.deepEqual(await api('besideSend', S.forked.sessionName, 'with a file', besideFile).then(result => result.started), true);
  await waitFor(async () => (await api('besideState', S.forked.sessionName)).messages.some(message => message.content?.includes?.('Beside reply with file.')), 'The chat beside did not answer the message with a file');
  assert.equal((await api('besideState', S.forked.sessionName)).messages.some(message => message.role === 'user' && message.content === 'with a file' && message.attachments?.some(file => file.name === 'note.txt')), true, 'The file is on the message');
  await evaluate('window.__besideOff(); true');
  // Opening it as the main chat promotes the same host; it is no longer beside.
  await api('switchSession', S.forked.sessionName);
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.forked.sessionName);
  assert.ok((await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'hello beside'), 'The promoted chat keeps what was said beside');
  assert.equal(await api('besideState', S.forked.sessionName), null, 'A chat that became the open chat is no longer beside');
  await openChat(S.keptChat);
  // In the pane: type, send, read the answer, close.
  await setDock(['chat']);
  await evaluate(`localStorage.setItem(${JSON.stringify('flexcrew.chatview.v1.' + S.keptChat)}, ${JSON.stringify(S.forked.sessionName)})`);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] textarea[aria-label="Message to this chat"]:not([disabled])')`), 'The chat pane did not offer a composer');
  S.reply = 'Beside reply two.';
  await evaluate(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the pane'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(() => evaluate(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled');
  await evaluate(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('Beside reply two.')`), 'The pane did not show the answer', 20000);
  assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('typed in the pane')`), 'The pane shows what was typed');
  await shot('dock-chat-writable');
  // An approval the second chat raises is drawn in the pane (not in the open chat) and answering it lets the chat finish.
  S.script = [{ tool: 'write_file', args: { path: 'beside-approval.txt', content: 'from beside' } }, 'Wrote it beside.'];
  S.reply = 'Wrote it beside.';
  await evaluate(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'write a file please'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(() => evaluate(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled for the approval check');
  await evaluate(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] [role="alert"][aria-label="Approval needed"]')`), 'The second chat\'s approval did not appear in its pane', 20000);
  assert.equal(await evaluate(`!!document.querySelector('main [role="alert"][aria-label="Approval needed"]') && !document.querySelector('aside[aria-label="Docked panes"] [role="alert"][aria-label="Approval needed"]')`), false, 'The approval belongs to the pane');
  assert.equal(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('Wrote it beside.')`), false, 'The chat waits for the approval');
  await shot('dock-chat-approval');
  await evaluate(`[...document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Approval needed"] button')].find(b => b.textContent.trim() === 'Allow once').click()`);
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('Wrote it beside.')`), 'Answering the approval did not let the chat finish', 20000);
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close chat pane"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the chat pane must remove the dock');
  await waitFor(async () => (await api('besideState', S.forked.sessionName)) === null, 'Closing the pane must close the chat beside');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.keptChat);
  // Dragging a tab onto the edge of the pane splits the dock; the arrangement is read back into the layout and kept.
  await setDock(['plan', 'tasks']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Plan'), 'The Plan and Tasks tabs did not come back for the drag check');
  const dragResult = await evaluate(`(async () => {
      const aside = document.querySelector('aside[aria-label="Docked panes"]');
      const tab = [...aside.querySelectorAll('.dv-tab')].find(t => t.textContent.includes('Tasks'));
      const content = aside.querySelector('.dv-content-container');
      if (!tab || !content) return 'no tab or content';
      const data = new DataTransfer();
      const fire = (target, type, x, y) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: y }));
      const box = content.getBoundingClientRect();
      const x = box.right - 8, y = box.top + box.height / 2;
      fire(tab, 'dragstart', 0, 0);
      for (const type of ['dragenter', 'dragover']) fire(content, type, x, y);
      await new Promise(resolve => setTimeout(resolve, 100));
      fire(content, 'drop', x, y);
      fire(tab, 'dragend', x, y);
      return 'dropped';
    })()`);
  assert.equal(dragResult, 'dropped', 'The synthetic drag could not be performed');
  await waitFor(async () => JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root.kind === 'split', 'Dropping a tab on the pane edge did not split the dock', 8000);
  const split = JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root;
  assert.equal(split.direction, 'row', 'A drop on the right edge puts the tab beside the other');
  assert.deepEqual(split.children.map(child => child.panes), [['plan'], ['tasks']], 'Each pane is in its own group, Tasks on the right');
  await shot('dock-split');
  // Dragging the divider resizes the two groups, and the new sizes are kept.
  const resized = await evaluate(`(async () => {
      const sash = document.querySelector('aside[aria-label="Docked panes"] .dv-sash');
      if (!sash) return 'no sash';
      const box = sash.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const mouse = (target, type, clientX) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      mouse(sash, 'pointerdown', x);
      for (const step of [-20, -60, -100]) { mouse(document, 'pointermove', x + step); await new Promise(resolve => setTimeout(resolve, 30)); }
      mouse(document, 'pointerup', x - 100);
      return 'dragged';
    })()`);
  assert.equal(resized, 'dragged', 'The divider could not be dragged');
  await waitFor(async () => {
    const sizes = JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root.sizes;
    return Array.isArray(sizes) && sizes[0] < 0.45;
  }, 'Dragging the divider left did not shrink the first pane and keep the sizes', 8000);
  await setDock(['plan']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
  await waitFor(async () => !(await dockExists()), 'The dock did not close after the drag check');
  step('dock: Changes, Timeline, Terminal, a file, Plan, the Browser and another chat (read only) dock beside the chat, the layout is remembered per chat, closing empties the dock');
}
