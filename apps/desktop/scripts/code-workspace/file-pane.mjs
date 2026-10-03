import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `file-pane` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function filePane(t) {
  const { S, api, clickButton, evaluate, hello, home, planned, project, refused, shot, sleep, step, waitFor } = t;
  // ---- Editable file pane ------------------------------------------------------------------------
  // (hello: see the shared paths above)

  let opened = await api('openEditableFile', 'src/hello.txt');
  assert.equal(opened.content, 'hello\n');
  assert.equal(opened.fullPath, hello);
  assert.equal(opened.readOnlyReason, undefined);
  let saved = await api('saveEditableFile', { filePath: opened.fullPath, content: 'hello world\n', baseRevision: opened.revision });
  assert.equal(saved.status, 'saved');
  assert.equal(readFileSync(hello, 'utf8'), 'hello world\n');
  step('file pane: opens a workspace file and saves an edit based on its revision');

  // The file changes on disk (as the agent would change it): the stale save is refused.
  writeFileSync(hello, 'changed by the agent\n');
  const conflict = await api('saveEditableFile', { filePath: opened.fullPath, content: 'mine\n', baseRevision: saved.revision });
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.current.content, 'changed by the agent\n');
  assert.equal(readFileSync(hello, 'utf8'), 'changed by the agent\n', 'A conflicting save must write nothing');
  const overridden = await api('saveEditableFile', { filePath: opened.fullPath, content: 'mine\n', baseRevision: saved.revision, override: true });
  assert.equal(overridden.status, 'saved');
  assert.equal(readFileSync(hello, 'utf8'), 'mine\n');
  step('file pane: a save over a file that changed on disk is refused until the user overrides');

  // Scope: nothing outside the chat's folders, FlexCrew settings and ignored files stay view-only.
  const outsideFile = join(home, 'outside.txt');
  writeFileSync(outsideFile, 'outside');
  mkdirSync(join(project, '.flexcrew'), { recursive: true });
  writeFileSync(join(project, '.flexcrew', 'mcp.json'), '{}');
  assert.match(await refused('openEditableFile', outsideFile), /outside/);
  assert.match(await refused('openEditableFile', '../outside.txt'), /outside/);
  assert.match(await refused('saveEditableFile', { filePath: outsideFile, content: 'x', baseRevision: overridden.revision }), /outside/);
  assert.equal(readFileSync(outsideFile, 'utf8'), 'outside');
  const settingsFile = await api('openEditableFile', '.flexcrew/mcp.json');
  assert.match(settingsFile.readOnlyReason, /view-only/);
  assert.match(await refused('saveEditableFile', { filePath: settingsFile.fullPath, content: '{"x":1}', baseRevision: settingsFile.revision }), /view-only/);
  const ignoredFile = await api('openEditableFile', 'secret.env');
  assert.match(ignoredFile.readOnlyReason, /ignored/);
  assert.match(await refused('saveEditableFile', { filePath: ignoredFile.fullPath, content: 'KEY=2', baseRevision: ignoredFile.revision }), /ignored/);
  assert.equal(readFileSync(join(project, 'secret.env'), 'utf8'), 'KEY=1');
  assert.match(await refused('saveEditableFile', { filePath: hello, content: 'x', baseRevision: { mtimeMs: 1, hash: 'nope' } }), /revision/);
  assert.match(await refused('saveEditableFile', null), /Invalid/);
  step('file pane: files outside the chat are refused; settings and ignored files are view-only');

  // Real text input (Monaco reads the browser's edit context, which scripted DOM edits bypass).
  // Another app can take the keyboard while the test runs, so typing is checked and repeated.
  const editorText = () => evaluate(`document.querySelector('.monaco-editor .view-lines')?.textContent ?? ''`);
  const typeInEditor = async text => {
    const marker = text.trim();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      S.win.show();
      S.win.focus();
      S.win.webContents.focus();
      await sleep(150);
      await evaluate(`document.querySelector('.monaco-editor textarea, .monaco-editor .native-edit-context').focus()`);
      await S.win.webContents.insertText(text);
      await sleep(250);
      if ((await editorText()).replace(/\u00a0/g, ' ').includes(marker)) return;
    }
    assert.fail(`The editor did not receive "${marker}"`);
  };
  // The pane itself: open the file the agent wrote, type, and let auto-save write it.
  await evaluate(`Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Open').at(-1).click()`);
  await waitFor(() => evaluate(`!!document.querySelector('.monaco-editor textarea, .monaco-editor .native-edit-context')`), 'The file pane did not open the editor');
  // The file opens as a full page over the app, like Settings, not as a popup.
  assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'A file must not open as a dialog');
  assert.ok(await evaluate(`document.querySelector('[role="region"][aria-label="Files"] nav[aria-label="Open files"]').innerText.includes('planned.txt')`), 'The Files page must list the open file');
  await waitFor(() => evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent === 'Saved'`), 'A freshly opened file must show Saved');
  assert.equal(await evaluate(`document.querySelector('[role="region"][aria-label="Files"] input[type="checkbox"]').checked`), true, 'Auto-save must be on by default');
  await typeInEditor('EDITED ');
  await waitFor(() => readFileSync(planned, 'utf8').includes('EDITED '), 'Auto-save did not write the edit', 6000);
  await waitFor(() => evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent === 'Saved'`), 'The pane must return to Saved');
  await shot('file-pane');
  step('file pane: typing in the editor is auto-saved to disk');

  // The agent changes the file while it is open: the next edit shows the conflict bar.
  writeFileSync(planned, 'rewritten by the agent\n');
  await typeInEditor('MORE ');
  await waitFor(() => evaluate(`!!document.querySelector('[role="region"][aria-label="Files"] [role="alert"]')`), 'A conflict must be shown').catch(async error => {
    console.error('file pane status:', await evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent`), '| editor:', JSON.stringify(await editorText()), '| disk:', JSON.stringify(readFileSync(planned, 'utf8')));
    throw error;
  });
  assert.equal(readFileSync(planned, 'utf8'), 'rewritten by the agent\n', 'The conflicting auto-save must write nothing');
  await sleep(1500);
  assert.equal(readFileSync(planned, 'utf8'), 'rewritten by the agent\n', 'Auto-save must stop while a conflict is open');
  await shot('file-pane-conflict');
  await clickButton('Discard');
  await waitFor(() => evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent === 'Saved'`), 'Discard must take the disk version');
  assert.equal(readFileSync(planned, 'utf8'), 'rewritten by the agent\n');
  // Escape inside the editor belongs to the editor; outside it, it leaves the page.
  await evaluate(`document.querySelector('.monaco-editor textarea, .monaco-editor .native-edit-context').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(200);
  assert.ok(await evaluate(`!!document.querySelector('[role="region"][aria-label="Files"]')`), 'Escape in the editor must not leave the Files page');
  // Outside the editor, Escape leaves the page as it leaves Settings.
  await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(() => evaluate(`!document.querySelector('[role="region"][aria-label="Files"]')`), 'Escape outside the editor did not leave the Files page');
  // Opened again, Back to app leaves it too; the chat behind it is not reachable while it is open.
  await evaluate(`Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Open').at(-1).click()`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="region"][aria-label="Files"]')`), 'The Files page did not open again');
  assert.equal(await evaluate(`document.activeElement?.getAttribute('aria-label')`), 'Back to app', 'The page takes focus when it opens');
  assert.equal(await evaluate(`!!document.querySelector('[inert] textarea')`), true, 'The app behind the Files page must be inert');
  await evaluate(`document.querySelector('[role="region"][aria-label="Files"] button[aria-label="Back to app"]').click()`);
  await waitFor(() => evaluate(`!document.querySelector('.monaco-editor')`), 'Back to app did not close the Files page');
  step('file pane: a change on disk stops auto-save and offers Override or Discard');
}
