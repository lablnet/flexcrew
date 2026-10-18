import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * The `changes-pane` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function changesPane(t) {
  const { S, api, clickButton, clipboard, evaluate, idle, planned, shot, sleep, step, waitFor } = t;
  // ---- Changes pane: what the chat changed, line comments, revert -------------------------------
  // This project has no Git, so the changes come from the edit snapshots of this chat.
  S.changed = await api('getSessionChanges');
  assert.equal(S.changed.source, 'snapshots');
  const plannedChange = S.changed.files.find(f => f.path === 'planned.txt');
  assert.ok(plannedChange, 'The file the agent created must be listed');
  assert.equal(plannedChange.status, 'added');
  assert.equal(plannedChange.before, null);
  assert.equal(plannedChange.after, readFileSync(planned, 'utf8'));

  await t.openInPanel('Changes');
  await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Changed files"] button')`), 'The Changes pane did not list files');
  await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Changed files"] button')).find(b => b.title === 'planned.txt').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('.monaco-diff-editor .editor.modified .view-line')`), 'The diff did not render');
  assert.equal(await evaluate(`document.querySelector('textarea[aria-label="Comment"]').disabled`), true, 'A comment needs a selected line first');
  // Copy patch puts every change on the clipboard as one unified diff.
  clipboard.writeText('');
  for (let attempt = 0; attempt < 5 && !clipboard.readText().includes('+++ b/planned.txt'); attempt += 1) {
    // The page may only write the clipboard while it has focus.
    S.win.show(); S.win.focus(); S.win.webContents.focus();
    // A real click carries a user gesture, which the clipboard needs.
    await S.win.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Copy patch' || b.textContent.trim() === 'Copied').click()`, true);
    await sleep(300);
  }
  assert.ok(clipboard.readText().includes('+++ b/planned.txt'), 'Copy patch did not copy a diff');
  assert.ok(clipboard.readText().includes('--- /dev/null'), 'A new file is a diff from /dev/null');
  // Put the cursor in the changed (right-hand) file, as clicking its first line does. Focus can
  // be taken by another app on a shared desktop, so it is repeated until the pane reacts.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    S.win.show();
    S.win.focus();
    S.win.webContents.focus();
    await evaluate(`(() => { document.activeElement?.blur?.(); document.querySelector('.monaco-diff-editor .editor.modified textarea, .monaco-diff-editor .editor.modified .native-edit-context').focus(); return true; })()`);
    await sleep(300);
    if (await evaluate(`document.querySelector('textarea[aria-label="Comment"]')?.disabled === false`)) break;
  }
  await waitFor(() => evaluate(`document.querySelector('textarea[aria-label="Comment"]')?.disabled === false`), 'Clicking a line did not enable the comment box');
  assert.ok(await evaluate(`document.querySelector('section[aria-label="Changes"]').innerText.includes('Comment on planned.txt:1')`), 'The comment must name the file and line');
  // Type the note the way React sees typing.
  await evaluate(`(() => { const box = document.querySelector('textarea[aria-label="Comment"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Please add a heading here.'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await clickButton('Add comment');
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Comments"]')?.innerText.includes('Please add a heading here.')`), 'The comment was not added to the list');
  await shot('changes-pane');
  const messagesBeforeReview = (await evaluate('window.agentApi.getState()')).messages.length;
  S.script = ['Thanks, I will add a heading.'];
  await clickButton('Send 1 comment');
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.length > messagesBeforeReview, 'Sending comments did not send a message');
  await idle();
  S.state = await evaluate('window.agentApi.getState()');
  const review = S.state.messages.find(m => m.role === 'user' && String(m.content).includes('Review comment on your changes:'));
  assert.ok(review, 'The comments must arrive as one user message');
  assert.ok(String(review.content).includes('**planned.txt:1**') && String(review.content).includes('Please add a heading here.'));
  assert.ok(String(review.content).includes(readFileSync(planned, 'utf8').split('\n')[0]), 'The message must quote the line');
  assert.ok(S.state.messages.some(m => String(m.content).includes('Thanks, I will add a heading.')), 'The agent must answer the review');
  // A tab of the panel stays where it is after sending; closing it is the user's choice.
  assert.equal(await evaluate(`!!document.querySelector('nav[aria-label="Changed files"]')`), true, 'The Changes tab stays open after sending');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close changes"]').click(); true`);
  await waitFor(() => evaluate(`!document.querySelector('nav[aria-label="Changed files"]')`), 'Closing the Changes tab did not close it');
  step('changes pane: lists what the chat changed, a line comment is sent as one message with file:line and the quoted line');
}
