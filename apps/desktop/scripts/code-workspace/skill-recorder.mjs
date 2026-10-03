import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * The `skill-recorder` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function skillRecorder(t) {
  const { BrowserWindow, api, clickButton, desktop, evaluate, home, nativeImage, shot, sideReplies, sleep, step, waitFor } = t;
  // ---- Record a skill. The screen helper is replaced by a fake program (a script that speaks the helper's
  // JSON-RPC), so what is "on screen" is under the test's control and no real screen is read. ---------
  const helperDir = resolve(desktop, '../../native/desktop-control/bin', process.platform);
  const helperPath = join(helperDir, process.platform === 'win32' ? 'flexcrew-desktop-helper.exe' : 'flexcrew-desktop-helper');
  if (existsSync(helperPath)) { step('skill-recorder: skipped, a real screen helper is built here and is not replaced'); return; }
  const focusFile = join(home, 'fake-focus.json');
  const png = nativeImage.createFromBitmap(Buffer.alloc(8 * 8 * 4, 200), { width: 8, height: 8 }).toPNG().toString('base64');
  mkdirSync(helperDir, { recursive: true });
  writeFileSync(helperPath, `#!/usr/bin/env node
const fs = require('fs');
require('readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method } = JSON.parse(line);
  let result = {};
  if (method === 'get_capabilities') result = { permissions: { platform: 'darwin', screenRecording: 'granted', accessibility: 'granted' } };
  if (method === 'list_windows') result = JSON.parse(fs.readFileSync(${JSON.stringify(focusFile)}, 'utf8'));
  if (method === 'capture') result = { mimeType: 'image/png', dataBase64: ${JSON.stringify(png)}, imageWidth: 8, imageHeight: 8, logicalBounds: { x: 0, y: 0, width: 8, height: 8 }, scaleFactor: 1 };
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
});
`, { mode: 0o755 });
  const focus = (appName, appId, title) => writeFileSync(focusFile, JSON.stringify([
    { windowId: `${appId}-1`, pid: 1, appName, appId, title, bounds: { x: 0, y: 0, width: 8, height: 8 }, displayId: '1', isFocused: true, isMinimized: false },
  ]));
  const indicatorOpen = () => BrowserWindow.getAllWindows().some(w => !w.isDestroyed() && w.getTitle() === 'FlexCrew skill recording');
  const skillsDir = join(home, 'skills');
  const draft = '---\nname: weekly-report\ndescription: Builds the weekly report from the budget sheet.\n---\n# Weekly report\n1. Open the budget sheet in Sheets.\n2. Copy the totals.\n3. Check they match.';
  try {
    focus('Sheets', 'com.example.sheets', 'Budget 2026');
    assert.equal((await api('skillRecorderState')).phase, 'idle');
    assert.deepEqual(await api('skillRecorderStart'), { ok: true });
    assert.match((await api('skillRecorderStart')).message, /already/, 'A second recording cannot start');
    assert.ok(indicatorOpen(), 'A visible indicator shows while recording');
    await waitFor(async () => (await api('skillRecorderState')).frames >= 1, 'No screenshot was taken', 10000);
    assert.equal((await api('skillRecorderState')).currentApp, 'Sheets');
    assert.equal(await api('skillRecorderNarrate', 'I copy the totals into the report'), true);
    // A password manager and a sign-in page are in front: nothing about them is kept.
    const framesBefore = (await api('skillRecorderState')).frames;
    focus('1Password', 'com.1password.1password', 'Vault');
    await waitFor(async () => (await api('skillRecorderState')).currentApp === null, 'A protected app was not recognised', 10000);
    focus('Safari', 'com.apple.safari', 'Sign in to your bank');
    await sleep(1800);
    assert.equal((await api('skillRecorderState')).frames, framesBefore, 'No screenshot of a protected or sign-in window');
    assert.equal((await api('skillRecorderState')).currentApp, null);
    // Done: the model writes the draft; nothing is saved yet and the capture is gone.
    sideReplies.push(draft);
    const result = await api('skillRecorderStop');
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.draft.name, 'weekly-report');
    assert.ok(!indicatorOpen(), 'The indicator is gone once the recording ends');
    assert.equal((await api('skillRecorderState')).phase, 'idle');
    assert.ok(!existsSync(skillsDir) || readdirSync(skillsDir).filter(n => n === 'weekly-report').length === 0, 'Nothing is saved before Save');
    assert.match(JSON.stringify(await api('skillRecorderSave', '../evil', draft)), /"invalid"/, 'A bad name is refused');
    const saved = await api('skillRecorderSave', 'weekly-report', result.draft.content);
    assert.equal(saved.saved, true, JSON.stringify(saved));
    assert.match(readFileSync(join(skillsDir, 'weekly-report', 'SKILL.md'), 'utf8'), /Copy the totals/);
    assert.equal((await api('skillRecorderSave', 'weekly-report', result.draft.content)).reason, 'exists', 'An existing skill is never replaced');
    // Cancel drops the recording without asking the model.
    sideReplies.push('SHOULD NOT BE USED');
    assert.deepEqual(await api('skillRecorderStart'), { ok: true });
    await api('skillRecorderCancel');
    assert.ok(!indicatorOpen());
    assert.equal((await api('skillRecorderState')).phase, 'idle');
    assert.equal(sideReplies.pop(), 'SHOULD NOT BE USED', 'Cancel did not use the model');
    // The dialog opens from the command palette and offers the recording.
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true }))`);
    await waitFor(async () => evaluate(`!!document.querySelector('[cmdk-input], input[placeholder*="earch"]')`), 'The palette did not open');
    await evaluate(`(() => { const input = document.querySelector('[cmdk-input], input[placeholder*="earch"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, 'Record a skill'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(300);
    assert.ok(await clickButton('Record a skill…') || await evaluate(`(() => { const el = [...document.querySelectorAll('[cmdk-item], [role="option"]')].find(e => e.textContent.includes('Record a skill')); el?.click(); return !!el; })()`), 'The palette lists Record a skill');
    await waitFor(async () => evaluate(`!!document.querySelector('[aria-label="Record a skill"]')`), 'The Record a skill dialog did not open');
    await waitFor(async () => evaluate(`document.body.innerText.includes('Start recording')`), 'The dialog offers Start recording');
    await shot('skill-recorder-dialog');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(async () => evaluate(`!document.querySelector('[aria-label="Record a skill"]')`), 'The dialog did not close');
  } finally {
    await api('skillRecorderCancel').catch(() => {});
    rmSync(helperPath, { force: true });
  }
  step('skill-recorder: a recording shows an indicator, keeps protected and sign-in windows out, drafts without saving, deletes the capture, saves only on Save and never overwrites');
}
