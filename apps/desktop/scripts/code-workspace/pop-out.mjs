import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `pop-out` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function popOut(t) {
  const { S, BrowserWindow, api, dockExists, docked, evaluate, openChat, setDock, shot, sleep, step, waitFor } = t;
  // ---- Pop-out panes: Plan, Tasks and Chat in a window of their own, drawn by this window ------------
  const popoutOf = () => BrowserWindow.getAllWindows().find(window => !window.isDestroyed() && window.webContents.getURL().includes('popout.html'));
  // executeJavaScript on a window that is still navigating can wait forever, so every call is bounded.
  const inPopout = code => Promise.race([popoutOf().webContents.executeJavaScript(code), sleep(3000).then(() => { throw new Error('popout did not answer'); })]);
  await setDock(['plan']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Plan'), 'The Plan pane did not dock for the pop-out check');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out plan"]').click()`);
  await waitFor(async () => !!popoutOf() && await inPopout(`!!document.querySelector('section[aria-label="Plan"]')`).catch(() => false), 'The Plan did not appear in its own window', 20000);
  await waitFor(async () => !(await dockExists()), 'A popped-out pane must leave the dock');
  const planBox = await inPopout(`(() => { const el = document.querySelector('section[aria-label="Plan"]'); const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(el).display, bg: getComputedStyle(el).backgroundColor, text: el.textContent }; })()`);
  assert.ok(planBox.w > 250 && planBox.h > 250 && planBox.display === 'flex', 'The popped-out pane has a real size and its styles');
  assert.notEqual(planBox.bg, 'rgba(0, 0, 0, 0)', 'The theme reached the window');
  assert.ok(planBox.text.includes('No active plan'), 'The pane shows the chat\'s plan');
  // The window is not a trusted renderer: its own preload copy cannot call the app.
  const popoutCall = await inPopout(`(() => { const api = window.agentApi; if (!api?.getState) return Promise.resolve('no-api'); return Promise.race([api.getState().then(() => 'allowed', () => 'refused'), new Promise(resolve => setTimeout(() => resolve('no-answer'), 1500))]); })()`);
  assert.equal(popoutCall, 'no-api', 'The popped-out window has no copy of the app API at all (it gets an empty preload, not the parent\'s)');
  // Put it back.
  // The click closes the window it runs in, so its result never comes back.
  await inPopout(`document.querySelector('button[aria-label="Dock plan back"]').click()`).catch(() => undefined);
  await waitFor(async () => !popoutOf() && await docked('Plan'), 'Dock back did not return the pane to the dock', 20000);
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the Plan must remove the dock');
  // The terminal in its own window: the shell is the same one, output reaches the new window, and it measures itself there.
  await setDock(['terminal']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Terminal'), 'The Terminal pane did not dock for the pop-out check');
  const popTab = await api('terminalOpen', 80, 24);
  await api('terminalInput', popTab.id, 'echo before-popout-marker\r');
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [data-terminal-tab]')?.textContent.includes('before-popout-marker') ?? false`), 'The docked terminal did not show the shell output');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out terminal"]').click()`);
  await waitFor(async () => !!popoutOf() && await inPopout(`document.querySelector('[data-terminal-tab]')?.textContent.includes('before-popout-marker') ?? false`).catch(() => false), 'The terminal did not appear in its own window with what the shell printed before', 20000);
  assert.equal(await evaluate(`!!document.querySelector('section[aria-label="Terminal"]')`), false, 'A popped-out terminal is not also a drawer under the chat');
  await api('terminalInput', popTab.id, 'echo after-popout-marker\r');
  await waitFor(() => inPopout(`document.querySelector('[data-terminal-tab]')?.textContent.includes('after-popout-marker') ?? false`), 'New shell output did not reach the terminal in its own window', 20000);
  const termBox = await inPopout(`(() => { const el = document.querySelector('[data-terminal-tab] .xterm-screen'); const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
  assert.ok(termBox.w > 200 && termBox.h > 100, `The terminal in its own window measured itself (${JSON.stringify(termBox)})`);
  // Typing in the window reaches the shell (xterm's own textarea, in that window's document).
  await inPopout(`(() => { const area = document.querySelector('[data-terminal-tab] textarea'); area.focus(); return true; })()`);
  popoutOf().webContents.focus();
  for (const character of 'echo typed-in-popout') popoutOf().webContents.sendInputEvent({ type: 'char', keyCode: character });
  popoutOf().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
  popoutOf().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
  await waitFor(() => inPopout(`(document.querySelector('[data-terminal-tab]')?.textContent.match(/typed-in-popout/g) ?? []).length >= 2`), 'Typing in the terminal window did not reach the shell', 20000);
  await inPopout(`document.querySelector('button[aria-label="Dock terminal back"]').click()`).catch(() => undefined);
  await waitFor(async () => !popoutOf() && await docked('Terminal'), 'Dock back did not return the terminal to the dock', 20000);
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [data-terminal-tab]')?.textContent.includes('after-popout-marker') ?? false`), 'The terminal in the dock lost what the shell printed');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close terminal pane"]').click()`);
  await waitFor(async () => !(await dockExists()), 'Closing the Terminal must remove the dock');
  step('pop-out: the terminal moves to its own window with its shell, keeps printing, takes typing and comes back');

  // A file in its own window: Monaco draws and edits there.
  await setDock(['files']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('File'), 'The File pane did not dock for the pop-out check');
  assert.equal(await evaluate(`(() => { const button = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().endsWith('Open') && !b.closest('aside[aria-label="Docked panes"]')).at(-1); button?.click(); return !!button; })()`), true, 'A chat card opens a file');
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] .monaco-editor .view-line')`), 'The docked file did not show its text');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out file"]').click()`);
  await waitFor(async () => !!popoutOf() && await inPopout(`Array.from(document.querySelectorAll('.monaco-editor .view-line')).some(line => line.textContent.trim().length > 0)`).catch(() => false), 'The file did not appear in its own window with its text', 25000);
  const measure = () => inPopout(`(() => { const el = document.querySelector('.monaco-editor'); const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
  // The new window lays the editor out a moment after its text shows, so wait for a real size instead of reading once.
  await waitFor(async () => { const box = await measure(); return box.w > 250 && box.h > 150; }, 'The editor in its own window did not get a real size').catch(() => {});
  const editorBox = await measure();
  assert.ok(editorBox.w > 250 && editorBox.h > 150, `The editor in its own window has a real size (${JSON.stringify(editorBox)})`);
  // Making the window bigger makes the editor bigger: it fills the window, not the size it opened with.
  popoutOf().setSize(900, 800);
  const grown = () => inPopout(`(() => { const r = document.querySelector('.monaco-editor').getBoundingClientRect(); const c = document.querySelector('.monaco-editor').parentElement.parentElement.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), win: innerWidth, winH: innerHeight, containerW: Math.round(c.width), containerH: Math.round(c.height) }; })()`);
  await waitFor(async () => { const box = await grown(); return box.w > box.win - 60 && box.h >= box.containerH - 4 && box.h > editorBox.h + 40; }, 'The popped-out editor did not grow with its window', 8000).catch(async error => { throw new Error(`${error.message}: ${JSON.stringify(await grown())}`); });
  // Monaco's own stylesheet reached the window: the editor has its line height and a visible gutter.
  assert.ok(await inPopout(`(() => { const line = document.querySelector('.monaco-editor .view-line'); return line && getComputedStyle(line).position === 'absolute'; })()`), 'Monaco\'s styles are applied in its own window');
  // Styles added to the main window after the window opened (Monaco's own) are copied too.
  await evaluate(`(() => { const style = document.createElement('style'); style.id = 'late-style-probe'; style.textContent = '.late-probe { color: rgb(1, 2, 3); }'; document.head.appendChild(style); })()`);
  await waitFor(() => inPopout(`!!document.getElementById('late-style-probe')`), 'A style added later did not reach the window');
  await evaluate(`document.getElementById('late-style-probe').textContent = '.late-probe { color: rgb(4, 5, 6); }'`);
  await waitFor(() => inPopout(`document.getElementById('late-style-probe').textContent.includes('rgb(4, 5, 6)')`), 'A style that changed was not copied again');
  await evaluate(`document.getElementById('late-style-probe').remove()`);
  await waitFor(() => inPopout(`!document.getElementById('late-style-probe')`), 'A removed style stayed in the window');
  await shot('popout-file');
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"] .monaco-editor')`), false, 'A popped-out file is not also a dialog');
  await inPopout(`document.querySelector('button[aria-label="Dock file back"]').click()`).catch(() => undefined);
  await waitFor(async () => !popoutOf() && await docked('File'), 'Dock back did not return the file to the dock', 20000);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] .monaco-editor .view-line')`), 'The file lost its text after docking back');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close file"], aside[aria-label="Docked panes"] [role="tab"] + button').click()`).catch(() => undefined);
  await setDock([]);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  step('pop-out: a file moves to its own window where Monaco draws it with its styles, and comes back');

  // Changes (a Monaco diff) in its own window.
  await setDock(['changes']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Changes'), 'The Changes pane did not dock for the pop-out check');
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] nav[aria-label="Changed files"] button')`), 'The docked Changes pane did not list files');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out changes"]').click()`);
  await waitFor(async () => !!popoutOf() && await inPopout(`!!document.querySelector('nav[aria-label="Changed files"] button') && !!document.querySelector('.monaco-diff-editor .view-line')`).catch(() => false), 'The changes did not appear in their own window with a diff', 25000);
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"][aria-label="Changes"]')`), false, 'A popped-out pane is not also a dialog');
  await inPopout(`document.querySelector('button[aria-label="Dock changes back"]').click()`).catch(() => undefined);
  await waitFor(async () => !popoutOf() && await docked('Changes'), 'Dock back did not return the changes to the dock', 20000);
  await setDock([]);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  step('pop-out: the changes (a Monaco diff) move to their own window and back');

  // Two panes can each have a window at the same time, and each window shows only its pane.
  const popoutsOf = () => BrowserWindow.getAllWindows().filter(window => !window.isDestroyed() && window.webContents.getURL().includes('popout.html'));
  const inWindowOf = (window, code) => Promise.race([window.webContents.executeJavaScript(code), sleep(3000).then(() => { throw new Error('popout did not answer'); })]);
  await setDock(['plan', 'tasks']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => docked('Plan'), 'Plan and Tasks did not dock for the two-window check');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out plan"]').click()`);
  await waitFor(async () => popoutsOf().length === 1, 'The first window did not open', 20000);
  await waitFor(() => docked('Tasks'), 'Tasks did not come to the front of the dock');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out tasks"]').click()`);
  await waitFor(async () => popoutsOf().length === 2, 'The second window did not open', 20000);
  await waitFor(async () => {
    const labels = await Promise.all(popoutsOf().map(window => inWindowOf(window, `document.querySelector('section[aria-label]')?.getAttribute('aria-label') ?? null`).catch(() => null)));
    return labels.slice().sort().join() === 'Plan,Tasks';
  }, 'Each window must show its own pane', 20000);
  await waitFor(async () => !(await dockExists()), 'With both panes popped out the dock is gone');
  for (const window of popoutsOf()) window.close();
  await waitFor(() => popoutsOf().length === 0, 'The two windows did not close');
  assert.equal(await dockExists(), false, 'Closed windows do not bring their panes back');
  // A chat popped out still sends: events work in the other window's document.
  await evaluate(`localStorage.setItem(${JSON.stringify('flexcrew.chatview.v1.' + S.keptChat)}, ${JSON.stringify(S.forked.sessionName)})`);
  await setDock(['chat']);
  await openChat(S.forked.sessionName);
  await openChat(S.keptChat);
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] textarea[aria-label="Message to this chat"]:not([disabled])')`), 'The chat pane did not offer a composer for the pop-out check');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out chat"]').click()`);
  await waitFor(async () => !!popoutOf() && await inPopout(`!!document.querySelector('textarea[aria-label="Message to this chat"]:not([disabled])')`).catch(() => false), 'The chat did not appear in its own window', 20000);
  S.reply = 'Popout reply.';
  S.script = [];
  await inPopout(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the popout'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await waitFor(() => inPopout(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled in the popped-out chat');
  await inPopout(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
  await waitFor(() => inPopout(`document.querySelector('[aria-label="Messages"]').textContent.includes('Popout reply.')`), 'The popped-out chat did not show the answer', 20000);
  if (process.env.FLEXCREW_TEST_SHOTS) {
    popoutOf().showInactive();
    popoutOf().webContents.invalidate();
    await sleep(500);
    writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'popout-chat.png'), (await popoutOf().webContents.capturePage()).toPNG());
  }
  // Closing the window closes the pane: it does not come back by itself.
  popoutOf().close();
  await waitFor(() => !popoutOf(), 'The popped-out window did not close');
  await waitFor(async () => (await api('besideState', S.forked.sessionName)) === null, 'Closing the window must close the chat beside');
  assert.equal(await dockExists(), false, 'A closed popped-out pane does not return to the dock');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.keptChat);
  step('pop-out: Plan, Tasks and Chat can move to a window of their own (styles, theme, events work), the window cannot call the app, Dock back returns it, closing it closes the pane');
}
