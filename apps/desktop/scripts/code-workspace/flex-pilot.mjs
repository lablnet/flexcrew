import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Core's built client for the local connection, as the command line and the MCP server use it. */
const remoteClient = () => import(pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../../../../packages/core/dist/services/flexPilot/remote/remoteClient.js')).href);

/**
 * The `flex-pilot` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * The fixture's model cannot read images, so no run starts here: this checks the Flex Pilot bar
 * (its own window, opened from the palette), the host's refusals and argument checks over the
 * bar's scoped API, the notes in Settings and a live call's routes. Whole runs are covered by the
 * core tests with a fake desktop bridge.
 */
export default async function flexPilot(t) {
  const { S, BrowserWindow, api, evaluate, ipcMain, runFromPalette, sleep, step, waitFor } = t;
  const barWindow = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().includes('flexPilotBar.html'));
  const inBar = (js) => barWindow().webContents.executeJavaScript(js);
  const bar = (method, ...args) => inBar(`window.flexPilotBarApi.${method}(...${JSON.stringify(args)})`);

  // A saved routine, written before the bar opens so the bar lists it (it reads routines when it starts).
  writeFileSync(join(process.env.FLEXCREW_HOME, 'flex-pilot-routines.json'), JSON.stringify([
    { name: 'New note', plan: { request: 'make a note', app: 'Notes', steps: [{ action: 'press', role: 'AXButton', label: 'New Note' }] }, savedAt: 1 },
    { name: 'Tampered', plan: { request: 'x', app: null, steps: [{ action: 'click', x: 1, y: 1 }] }, savedAt: 2 },
  ]));

  // The palette opens the bar: its own window, over the app.
  assert.ok(await runFromPalette('Flex Pilot: do a task', 'Flex Pilot'), 'The palette lists Flex Pilot');
  await waitFor(async () => !!barWindow()?.isVisible(), 'The Flex Pilot bar did not open');
  await waitFor(async () => inBar(`!!document.querySelector('[aria-label="What should Flex Pilot do?"]')`), 'The bar did not draw');

  // The first-run introduction: where screenshots go before any leave, what is missing with the place
  // to fix it, a practice run that cannot start without a model that sees, and a way to see it again.
  const welcome = `document.querySelector('[aria-label="Welcome to Flex Pilot"]')`;
  await waitFor(async () => inBar(`(() => { const w = ${welcome}; return !!w && w.innerText.includes('Nothing is sent until you start a task.') && w.innerText.includes('Open Settings'); })()`), 'The bar opens with the introduction');
  assert.equal(await inBar(`[...${welcome}.querySelectorAll('button')].find(b => b.textContent === 'Practice safely').disabled`), true, 'Practice needs a model that can see');
  assert.equal(await bar('openFix', 'x-apple.systempreferences:anything'), false, 'Only the fixed privacy pages open');
  assert.deepEqual(Object.keys(await bar('welcomeFacts')).sort(), ['memoryOn', 'platform']);
  await inBar(`[...${welcome}.querySelectorAll('button')].find(b => b.textContent === 'Got it').click()`);
  await waitFor(async () => inBar(`!${welcome} && !!document.querySelector('[aria-label="Before Flex Pilot can work"]')`), 'Got it closes the introduction');
  await inBar(`[...document.querySelectorAll('footer button')].find(b => b.textContent === 'Introduction').click()`);
  await waitFor(async () => inBar(`!!${welcome}`), 'The introduction can be shown again');
  await inBar(`[...${welcome}.querySelectorAll('button')].find(b => b.textContent === 'Got it').click()`);
  await waitFor(async () => inBar(`!${welcome}`), 'Got it closes it again');

  // The bar's page can reach only its own scoped API: not the app's, and no notes or settings.
  assert.equal(await inBar('typeof window.agentApi'), 'undefined', 'The bar has no app API');
  assert.equal(await inBar(`['notes', 'setInstructions', 'callTask', 'showBar'].some(k => k in window.flexPilotBarApi)`), false, 'The bar cannot change notes or start a call');
  assert.equal(await bar('state'), null, 'No run before one is started');

  // The host checks everything the bar sends.
  assert.deepEqual(await bar('start', null), { started: false, reason: 'invalid request' });
  assert.deepEqual(await bar('start', { task: '', mode: 'background', app: null }), { started: false, reason: 'say what Flex Pilot should do' });
  assert.deepEqual(await bar('start', { task: 'x', mode: 'act', app: null }), { started: false, reason: 'unknown mode' });
  assert.match((await bar('start', { task: 'x', mode: 'drive', app: 'Notes' })).reason, /allow it first/);
  assert.deepEqual(await bar('start', { task: 'x', mode: 'background', app: '1Password' }), {
    started: false,
    reason: 'Control of protected security/settings app "1Password" is blocked for safety.',
  });
  // A model that cannot see is refused before anything touches the screen.
  assert.match((await bar('start', { task: 'open the menu', mode: 'background', app: null })).reason, /cannot see the screen/);
  assert.equal(await bar('answer', 'q-1', 'yes'), 'invalid', 'Only a real boolean answers');
  assert.equal(await bar('answer', 'q-1', true), 'unknown', 'No question is open');
  assert.deepEqual(await bar('replay', 'missing'), { started: false, reason: 'that task is no longer in the history' });
  const readiness = await bar('readiness');
  assert.equal(readiness.ready, false);
  assert.match(readiness.items.find((item) => item.id === 'model')?.label ?? '', /cannot see the screen/);

  // Routines: a tampered one is dropped; a routine runs only as "run <name>" in a mode that acts; the
  // window can save only what the host itself recorded, and can remove one.
  assert.deepEqual((await bar('routines')).map((r) => r.name), ['New note'], 'A routine that does not pass the checks is dropped');
  await waitFor(async () => inBar(`!!document.querySelector('[aria-label="Run routine: New note"]')`), 'The bar lists the saved routine');
  assert.deepEqual(await bar('start', { task: 'run new note', mode: 'guide', app: null }), { started: false, reason: 'a routine acts: choose In the background or Take over to run it' });
  assert.match((await bar('start', { task: 'run new note', mode: 'background', app: null })).reason, /cannot see the screen/, 'A routine run goes through the same checks as any task');
  assert.deepEqual(await bar('saveRoutine', 'some-run', 'Mine'), { ok: false, reason: 'that task can no longer be saved as a routine' });
  // A saved routine can be reviewed (its steps in words) and renamed.
  await inBar(`document.querySelector('[aria-label="Review routine: New note"]').click()`);
  await waitFor(async () => inBar(`(document.querySelector('[aria-label="Steps of New note"]')?.innerText ?? '').includes('Press the button "New Note"')`), 'A routine shows its steps');
  assert.deepEqual(await bar('renameRoutine', 'New note', 'my token'), { ok: false, reason: 'that name looks like it is about a password or key' });
  assert.equal((await bar('renameRoutine', 'New note', 'Quick note')).ok, true);
  assert.deepEqual((await bar('routines')).map((r) => r.name), ['Quick note']);
  assert.equal((await bar('renameRoutine', 'Quick note', 'New note')).ok, true);
  await inBar(`document.querySelector('[aria-label="Remove routine: New note"]').click()`);
  await waitFor(async () => inBar(`!document.querySelector('section[aria-label="Routines"]')`), 'A routine can be removed');
  assert.deepEqual(await bar('routines'), []);

  // What Flex Pilot spent: today's total in the footer (the fixture spends nothing here).
  assert.deepEqual(await bar('usage'), { todayUsd: (await bar('usage')).todayUsd, dailyLimitUsd: null, lastTask: null });
  await waitFor(async () => inBar(`/^Today \\$\\d+\\.\\d\\d$/.test(document.querySelector('[aria-label="Spent today"]')?.textContent ?? '')`), 'The bar shows what was spent today');

  // The bar itself: the microphone, what is missing, the task, the modes and Drive's consent.
  assert.equal(await inBar(`!!document.querySelector('[aria-label="Type while speaking"]')`), true, 'The task can be spoken');
  assert.equal(await inBar(`!!document.querySelector('[aria-label="Before Flex Pilot can work"]')`), true, 'The bar says what is missing');

  // The microphone mute: muted, neither ⌘D nor the shortcut's summon opens the microphone.
  const muteButton = `document.querySelector('[aria-label="Mute the microphone"], [aria-label="Unmute the microphone"]')`;
  await inBar(`${muteButton}.click()`);
  await waitFor(async () => inBar(`${muteButton}.getAttribute('aria-pressed') === 'true' && document.body.innerText.includes('Microphone muted')`), 'The mute button mutes the microphone');
  assert.equal(await inBar(`document.querySelector('[aria-label="Type while speaking"]').disabled`), true, 'A muted microphone cannot be started');
  const mac = process.platform === 'darwin';
  await inBar(`document.querySelector('[aria-label="Flex Pilot"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'd', metaKey: ${mac}, ctrlKey: ${!mac}, bubbles: true }))`);
  barWindow().webContents.send('flex-pilot:summon', { app: null, listen: true });
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await inBar(`!!document.querySelector('[aria-label="Stop dictation"]')`), false, 'Muted, nothing starts listening');
  await inBar(`${muteButton}.click()`);
  await waitFor(async () => inBar(`${muteButton}.getAttribute('aria-pressed') === 'false' && document.body.innerText.includes('talk or type')`), 'Unmuting shows the talk or type switch again');
  const startDisabled = () => inBar(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start')?.disabled ?? null`);
  assert.equal(await startDisabled(), true, 'Start waits for a task');
  await inBar(`(() => { const el = document.querySelector('[aria-label="What should Flex Pilot do?"]'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, 'Open the File menu'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(async () => (await startDisabled()) === false, 'Start is offered once there is a task');
  const chooseMode = (label) => inBar(`[...document.querySelectorAll('[role="radio"]')].find(b => b.textContent.trim() === ${JSON.stringify(label)})?.click() ?? false`);
  assert.deepEqual(await inBar(`[...document.querySelectorAll('[role="radio"]')].map(b => b.textContent.trim())`), ['Show me', 'Plan only', 'Background', 'Take over']);
  await chooseMode('Take over');
  await waitFor(async () => inBar(`document.body.innerText.includes('Let Flex Pilot move my pointer')`), 'Take over asks for consent');
  assert.equal(await startDisabled(), true, 'Take over waits for consent');
  await chooseMode('Background');
  await waitFor(async () => (await startDisabled()) === false, 'Leaving Take over offers Start again');
  await inBar(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start').click()`);
  const alertText = () => inBar(`document.querySelector('[role="alert"]')?.textContent ?? ''`);
  try {
    await waitFor(async () => (await alertText()).includes('cannot see the screen'), 'The refusal is shown in the bar');
  } catch (error) {
    // Say what the bar showed instead, so a failure in a long run can be told apart.
    throw new Error(`${error.message}; the bar showed: ${JSON.stringify(await alertText())}`);
  }

  // Opened from another app (the shortcut, the menu-bar icon): aimed at that app, which can be dropped.
  barWindow().webContents.send('flex-pilot:summon', { app: 'Notes', listen: false });
  await waitFor(async () => inBar(`document.body.innerText.includes('In: Notes')`), 'The bar is aimed at the app in front');
  await inBar(`document.querySelector('[aria-label="Work on the whole screen instead"]').click()`);
  await waitFor(async () => inBar(`document.body.innerText.includes('In: Whole screen')`), 'The bar can work on the whole screen instead');
  // The window fits its content.
  const contentHeight = () => inBar(`Math.ceil(document.querySelector('[aria-label="Flex Pilot"]').getBoundingClientRect().height)`);
  try {
    await waitFor(async () => Math.abs(barWindow().getBounds().height - await contentHeight()) <= 2, 'The bar window fits its content');
  } catch (error) {
    throw new Error(`${error.message}: window ${barWindow().getBounds().height}px, content ${await contentHeight()}px`);
  }
  // The bar may use the microphone (and only that): asked the way the page asks, without opening it.
  assert.equal(await inBar(`navigator.permissions.query({ name: 'microphone' }).then(r => r.state)`), 'granted', 'The bar may use the microphone');
  assert.notEqual(await inBar(`navigator.permissions.query({ name: 'camera' }).then(r => r.state)`), 'granted', 'The bar may not use the camera');
  // A zoomed bar (in dev the zoom is shared with the app window, same origin) gets a window that fits it.
  barWindow().webContents.setZoomFactor(1.4);
  try {
    await waitFor(async () => {
      const bounds = barWindow().getBounds();
      return bounds.width === 532 && Math.abs(bounds.height - (await contentHeight()) * 1.4) <= 3;
    }, 'The zoomed bar fits its content');
    if (process.env.FLEXCREW_TEST_SHOTS) writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'flex-pilot-bar-zoomed.png'), (await barWindow().webContents.capturePage()).toPNG());
  } catch (error) {
    throw new Error(`${error.message}: window ${JSON.stringify(barWindow().getBounds())}, content ${await contentHeight()}px at zoom ${barWindow().webContents.getZoomFactor()}`);
  } finally {
    barWindow().webContents.setZoomFactor(1);
  }
  await waitFor(async () => barWindow().getBounds().width === 380, 'The bar did not return to its size');
  const folder = process.env.FLEXCREW_TEST_SHOTS;
  if (folder) writeFileSync(join(folder, 'flex-pilot-bar.png'), (await barWindow().webContents.capturePage()).toPNG());

  // A long task with many steps: the bar grows to its limit, then scrolls and keeps the newest step
  // (and why it failed) in view; the task is shown in full, not cut to one line.
  const sendEvent = (event) => barWindow().webContents.send('flex-pilot:event', event);
  const longTask = `Open Notes and make a note called Groceries ${'with milk, eggs and bread '.repeat(6)}`.trim();
  sendEvent({ type: 'state', view: { id: 'test-run', phase: 'working', mode: 'background', app: 'Notes', task: longTask, steps: 0, note: '' } });
  for (let i = 1; i <= 60; i++) sendEvent({ type: 'line', line: `click ${i} ${i}`, outcome: 'dispatched' });
  sendEvent({ type: 'line', line: 'open "Notes"', outcome: 'failed', reason: 'Notes is not allowed yet' });
  await waitFor(async () => inBar(`document.body.innerText.includes('Notes is not allowed yet')`), 'The bar shows the newest step and why it failed');
  const scroller = `document.querySelector('[aria-label="What Flex Pilot did"]').closest('.overflow-y-auto')`;
  try {
    await waitFor(async () => barWindow().getBounds().height <= 641 && (await inBar(`(() => { const el = ${scroller}; return el.scrollHeight > el.clientHeight; })()`)), 'The bar stops growing at its limit and scrolls');
    await waitFor(async () => inBar(`(() => { const el = ${scroller}; return el.scrollHeight - el.scrollTop - el.clientHeight <= 4; })()`), 'The newest step is in view');
  } catch (error) {
    throw new Error(`${error.message}: window ${JSON.stringify(barWindow().getBounds())} visible ${barWindow().isVisible()} focused ${barWindow().isFocused()}, page ${await inBar('document.visibilityState')}, list ${JSON.stringify(await inBar(`(() => { const el = ${scroller}; return [el.scrollHeight, el.clientHeight, el.scrollTop]; })()`))}`);
  }
  assert.ok(await inBar(`document.querySelector('[aria-label="Now"]').innerText.includes(${JSON.stringify(longTask)})`), 'The running task is shown in full');
  assert.ok(await inBar(`(() => { const now = document.querySelector('[aria-label="Now"]').getBoundingClientRect(); return now.top >= 0 && now.bottom <= window.innerHeight; })()`), 'The running task and Stop stay in view while the list scrolls');
  // A task for later can be added while one runs; the host never queues Take over.
  assert.equal(await inBar(`!!document.querySelector('[aria-label="A task for later"]')`), true, 'A running task offers a box for the next one');
  assert.match((await bar('queueTask', { task: 'x', mode: 'drive', app: 'Notes' })).reason, /allow it first|Take over/);
  assert.deepEqual(await bar('tasks'), []);
  assert.ok(await inBar(`[...document.querySelectorAll('[aria-label="What Flex Pilot did"] li')].some(li => li.innerText.includes('click 1 1'))`), 'Every step is kept in the list');
  if (folder) writeFileSync(join(folder, 'flex-pilot-bar-long.png'), (await barWindow().webContents.capturePage()).toPNG());
  // A risky step counts down and is cancelled unless the user says yes; pointing at it pauses the countdown.
  const risky = { type: 'confirm', id: 'q-risky', summary: 'press Send', reason: 'it sends a message', countdownMs: 5000 };
  sendEvent({ ...risky, expiresAt: Date.now() + 5000 });
  const question = `document.querySelector('[aria-label="Flex Pilot asks"]')`;
  await waitFor(
    async () => inBar(`(() => { const q = ${question}; return !!q && /Cancelled in [1-5] s/.test(q.innerText) && !!q.querySelector('[role="progressbar"]') && q.innerText.includes('Do it'); })()`),
    'A risky step shows its countdown, Cancel and Do it',
  );
  const holds = [];
  const holdHandler = ipcMain._invokeHandlers?.get('flex-pilot:hold');
  assert.ok(holdHandler, 'flex-pilot:hold is registered');
  ipcMain._invokeHandlers.set('flex-pilot:hold', (event, id, holding) => (holds.push([id, holding]), holdHandler(event, id, holding)));
  try {
    await inBar(`${question}.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))`);
    await waitFor(async () => holds.some(([id, holding]) => id === 'q-risky' && holding === true), 'Pointing at the question asks Flex Pilot to hold it');
  } finally {
    ipcMain._invokeHandlers.set('flex-pilot:hold', holdHandler);
  }
  sendEvent({ ...risky, expiresAt: Date.now() + 60_000, held: true, remainingMs: 3000 });
  await waitFor(async () => inBar(`${question}?.innerText.includes('Paused while you read') === true`), 'A held question says its countdown is paused');
  sendEvent({ type: 'confirm-ended', id: 'q-risky', how: 'timed_out' });
  await waitFor(async () => inBar(`!${question}`), 'A question that ran out leaves the bar');

  sendEvent({ type: 'answer', text: 'Open File, then choose Share.' });
  sendEvent({ type: 'finished', id: 'test-run', result: { status: 'stuck', summary: 'open "Notes" failed: Notes is not allowed yet (3 times in a row)', turns: 3, commands: 60 }, timing: null });
  await waitFor(async () => inBar(`(() => { const last = document.querySelector('[aria-label="Last task"]'); return !!last && last.innerText.includes(${JSON.stringify(longTask)}) && last.innerText.includes('Ended: it got stuck: open "Notes" failed'); })()`), 'The ended task and its result are shown in full');
  // The run's answer is a card with Copy; the copy route takes only plain text (the real clipboard is left alone here).
  await waitFor(async () => inBar(`(() => { const a = document.querySelector('[aria-label="Answer"]'); return !!a && a.innerText.includes('Open File, then choose Share.') && a.innerText.includes('Copy'); })()`), 'The answer is shown with Copy');
  assert.equal(await bar('copy', ''), false, 'Empty text is not copied');
  assert.equal(await inBar(`window.flexPilotBarApi.copy({ text: 'x' })`), false, 'Only text is copied');

  // Esc closes the bar.
  await inBar(`document.querySelector('[aria-label="What should Flex Pilot do?"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(async () => !barWindow()?.isVisible(), 'Esc did not close the bar');

  // Notes live in Settings, checked by the host: a secret is refused, a note is kept for its app only.
  assert.match((await api('flexPilotSetInstructions', 'password: hunter2hunter2')).reason, /password or key/);
  assert.deepEqual((await api('flexPilotAddAppNote', 'Notes', 'use the Work folder')).notes.apps, [{ app: 'Notes', notes: ['use the Work folder'] }]);
  assert.equal((await api('flexPilotResetNotes')).summary, 'Cleared 1 app note.');

  // A live call's routes: a call never gets Drive, and a refusal comes back as JSON for the model.
  assert.deepEqual(JSON.parse(await api('flexPilotCallTask', 'open the menu', 'drive', null)), { ok: false, error: 'mode must be one of background, guide, dry-run' });
  assert.match(JSON.parse(await api('flexPilotCallTask', 'open the menu', 'background', null)).error, /cannot see the screen/);
  assert.deepEqual(JSON.parse(await api('flexPilotCallStop')), { ok: true });
  await api('flexPilotCallEnded');

  // The Crew's Stop and "answer" go through the Crew's own route and are handled by the host.
  const crewAction = ipcMain._invokeHandlers?.get('crew:trigger-action');
  assert.ok(crewAction, 'crew:trigger-action is registered');
  const fromCrew = { sender: S.win.webContents, senderFrame: S.win.webContents.mainFrame };
  assert.equal(await crewAction(fromCrew, 'stop-flex-pilot'), true);
  assert.equal((await evaluate('window.agentApi.getVoicePresence()')).flexPilot, null);
  assert.equal(await crewAction(fromCrew, 'open-flex-pilot'), true);
  await waitFor(async () => !!barWindow()?.isVisible(), 'The Crew opens the bar');

  // The Flex Pilot button on the app's left rail opens the bar too.
  await inBar(`document.querySelector('[aria-label="What should Flex Pilot do?"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(async () => !barWindow()?.isVisible(), 'Esc did not close the bar');
  assert.ok(await evaluate(`(() => { const b = document.querySelector('aside[aria-label="Workspaces"] [aria-label="Flex Pilot"]'); b?.click(); return !!b; })()`), 'The rail has a Flex Pilot button');
  await waitFor(async () => !!barWindow()?.isVisible(), 'The rail button opens the bar');

  // The record of flagged steps: read back redacted (never what was typed), shown in Settings, deletable.
  writeFileSync(join(process.env.FLEXCREW_HOME, 'flex-pilot-flagged.json'), JSON.stringify([
    { at: Date.now(), app: 'Mail', line: 'type #2 "my private reply"', reason: 'sends: button "Send" (confirmed by user)', outcome: 'allowed' },
  ]));
  assert.deepEqual((await api('flexPilotFlaggedSteps')).map((f) => f.line), ['type #2 "…"'], 'What was typed is never read back');
  assert.equal(await inBar(`['flaggedSteps', 'clearFlaggedSteps'].some(k => k in window.flexPilotBarApi)`), false, 'The bar cannot read or delete the record');

  // Memory: the bar cannot reach it; Settings lists what is kept and forgets it; the host checks every argument.
  assert.equal(await inBar(`['memory', 'forgetMemory', 'clearMemory'].some(k => k in window.flexPilotBarApi)`), false, 'The bar cannot read or change memory');
  writeFileSync(join(process.env.FLEXCREW_HOME, 'flex-pilot-memory.json'), JSON.stringify({
    tasks: [{ text: 'Remember that I use Arc', at: 2 }, { text: 'my password is hunter22', at: 1 }],
    preferences: [{ text: 'I use Arc', at: 2 }],
  }));
  assert.deepEqual((await api('flexPilotMemory')).tasks.map((e) => e.text), ['Remember that I use Arc'], 'A kept secret is dropped when memory is read');
  assert.equal((await api('flexPilotForgetMemory', 'other', 0)).ok, false);

  // The bar's Settings opens the app's Flex Pilot settings, with the notes editor.
  await inBar(`document.querySelector('[aria-label="Flex Pilot settings"]').click()`);
  await waitFor(async () => evaluate(`document.body.innerText.includes('Your instructions and app notes') && document.body.innerText.includes('How fast Flex Pilot acts')`), 'Settings did not open at Flex Pilot');
  await waitFor(async () => !barWindow()?.isVisible(), 'The bar closes when Settings opens');
  const agentsPanel = `(() => { const s = document.querySelector('[aria-label="Connection for agents"]'); return { status: s?.textContent ?? null, copy: !!document.querySelector('[aria-label^="Copy: Claude Code"]'), named: document.body.innerText.includes('flexcrew-pilot') }; })()`;
  try {
    await waitFor(async () => { const p = await evaluate(agentsPanel); return !!p.status?.startsWith('Off: turn on') && p.copy && p.named; }, 'Settings shows how to set an agent up, with Copy');
  } catch (error) {
    throw new Error(`${error.message}: ${JSON.stringify(await evaluate(agentsPanel))}`);
  }
  await waitFor(async () => evaluate(`document.body.innerText.includes('Remember my recent tasks') && !!document.querySelector('ul[aria-label="Preferences you stated"] li')`), 'Settings shows the memory switch and what is remembered');
  await waitFor(async () => evaluate(`(() => { const list = document.querySelector('ul[aria-label="Flagged steps"]'); return !!list && list.innerText.includes('type #2 "…" in Mail') && !document.body.innerText.includes('my private reply'); })()`), 'Settings lists the flagged step, redacted');
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Delete record').click()`);
  await waitFor(async () => evaluate(`document.body.innerText.includes('The record was deleted.') && document.body.innerText.includes('Nothing was flagged yet.')`), 'The record can be deleted');
  await evaluate(`document.querySelector('[aria-label="Forget: I use Arc"]').click()`);
  await waitFor(async () => evaluate(`!document.querySelector('ul[aria-label="Preferences you stated"] li')`), 'A preference can be forgotten');
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Forget all').click()`);
  await waitFor(async () => evaluate(`document.body.innerText.includes('Flex Pilot forgot your recent tasks and preferences.') && document.body.innerText.includes('No tasks remembered yet.')`), 'Forget all clears the memory');
  assert.deepEqual(await api('flexPilotMemory'), { tasks: [], preferences: [] });
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(async () => evaluate(`!document.body.innerText.includes('Your instructions and app notes')`), 'Settings did not close');
  // The local connection for the command line and AI agents: closed until Settings allows it, it
  // checks every request like the bar does (never Take over), and closes again when turned off.
  const { callRemotePilot, RemotePilotUnavailableError } = await remoteClient();
  const remoteHome = { home: process.env.FLEXCREW_HOME };
  const setRemote = (on) => evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,flexPilotRemote:${on},revision:s.revision});return true;})()`);
  await assert.rejects(callRemotePilot({ op: 'status', id: null }, remoteHome), RemotePilotUnavailableError, 'Closed until Settings allows it');
  // Settings says how to set an agent up: this app's own binary runs the flexcrew pilot it ships.
  const mcpOff = await api('flexPilotMcpInfo');
  assert.deepEqual([mcpOff.allowed, mcpOff.listening], [false, false]);
  const server = JSON.parse(mcpOff.json).mcpServers['flexcrew-pilot'];
  assert.equal(server.command, process.execPath, 'The app\'s own binary runs it');
  assert.match(server.args[0], /out\/main\/pilotCli\.js$/);
  assert.equal(server.args[1], 'mcp');
  assert.deepEqual(server.env, { ELECTRON_RUN_AS_NODE: '1', FLEXCREW_HOME: process.env.FLEXCREW_HOME });
  assert.match(mcpOff.claudeCode, /^claude mcp add -e ELECTRON_RUN_AS_NODE=1 -e \S+ flexcrew-pilot -- /);
  // The bundled command really runs as Node: with the connection closed it says why and exits 2.
  const pilotCli = (args) => new Promise((resolve) => execFile(server.command, [server.args[0], ...args], { env: { ...server.env, PATH: process.env.PATH ?? '' } }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr })));
  assert.match((await pilotCli(['--help'])).stdout, /flexcrew pilot mcp/);
  const away = await pilotCli(['status']);
  assert.equal(away.code, 2, `The bundled command reports the app unreachable: ${JSON.stringify(away)}`);
  await setRemote(true);
  await waitFor(async () => (await callRemotePilot({ op: 'status', id: null }, remoteHome).catch(() => null))?.state === 'idle', 'The connection opens when allowed');
  assert.deepEqual([(await api('flexPilotMcpInfo')).allowed, (await api('flexPilotMcpInfo')).listening], [true, true], 'Settings says agents can reach Flex Pilot');
  const reached = await pilotCli(['status', '--json']);
  assert.deepEqual([reached.code, JSON.parse(reached.stdout)], [0, { state: 'idle' }], 'The bundled command reaches the app');
  assert.match((await callRemotePilot({ op: 'run', task: 'open the menu', mode: 'guide', app: null }, remoteHome)).reason, /cannot see the screen/, 'A task from another program is checked like any other');
  await assert.rejects(callRemotePilot({ op: 'run', task: 'x', mode: 'drive', app: 'Notes' }, remoteHome), /mode must be one of background, guide, dry-run/, 'Another program never gets Take over');
  assert.deepEqual(await callRemotePilot({ op: 'stop' }, remoteHome), { stopped: true });
  await setRemote(false);
  await waitFor(async () => (await callRemotePilot({ op: 'status', id: null }, remoteHome).then(() => false, (e) => e instanceof RemotePilotUnavailableError)), 'The connection closes when turned off');

  step('flex-pilot: the bar opens from the palette in its own window with only its scoped API and a first-run introduction that names where screenshots go, links the fixes, offers a practice run and can be shown again; the host refuses bad requests, protected apps and a model that cannot see; the bar offers the microphone, says what is missing, asks consent before Take over, shows refusals, is aimed at the app in front, fits its content and closes on Esc; notes in Settings refuse secrets; a call never gets Drive; the Crew can stop Flex Pilot and open the bar; the bar opens Settings at Flex Pilot; the record of flagged steps is redacted, shown in Settings and deletable; memory is out of reach of the bar and is listed, forgotten and cleared in Settings; the connection for other programs opens only while allowed and Settings shows how to set an agent up, checks every request and never gives Take over; saved routines are listed, checked, run only as "run <name>" in a mode that acts, saved only from the record the host made and removed; a running task offers a box for the next one and Take over is never queued; a long task with many steps is shown in full and the bar scrolls to its newest step; the rail button opens the bar');
}
