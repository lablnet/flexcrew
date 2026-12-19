import assert from 'node:assert/strict';

/**
 * The `flex-pilot` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * The fixture's model cannot read images, so no run starts here: this checks the host's
 * refusals and argument checks over real IPC, and the dialog from the command palette.
 * Whole runs are covered by the core tests with a fake desktop bridge.
 */
export default async function flexPilot(t) {
  const { S, api, clickButton, evaluate, ipcMain, shot, sleep, step, waitFor } = t;
  assert.equal(await api('flexPilotState'), null, 'No run before one is started');

  // The host checks everything the window sends.
  assert.deepEqual(await api('flexPilotStart', null), { started: false, reason: 'invalid request' });
  assert.deepEqual(await api('flexPilotStart', { task: '', mode: 'background' }), { started: false, reason: 'say what Flex Pilot should do' });
  assert.deepEqual(await api('flexPilotStart', { task: 'x', mode: 'act' }), { started: false, reason: 'unknown mode' });
  assert.match((await api('flexPilotStart', { task: 'x', mode: 'drive', app: 'Notes' })).reason, /allow it first/);
  assert.deepEqual(await api('flexPilotStart', { task: 'x', mode: 'background', app: '1Password' }), {
    started: false,
    reason: 'Control of protected security/settings app "1Password" is blocked for safety.',
  });
  // A model that cannot see is refused before anything touches the screen.
  assert.match((await api('flexPilotStart', { task: 'open the menu', mode: 'background' })).reason, /cannot see the screen/);
  assert.equal(await api('flexPilotState'), null);
  assert.equal(await api('flexPilotAnswer', 'q-1', 'yes'), 'invalid', 'Only a real boolean answers');
  assert.equal(await api('flexPilotAnswer', 'q-1', true), 'unknown', 'No question is open');
  await api('flexPilotStop');

  // Readiness names what is missing; the fixture's model cannot see.
  const readiness = await api('flexPilotReadiness');
  assert.equal(readiness.ready, false);
  assert.match(readiness.items.find((item) => item.id === 'model')?.label ?? '', /cannot see the screen/);
  // Notes are checked by the host: a secret is refused, a note is kept for its app only.
  assert.match((await api('flexPilotSetInstructions', 'password: hunter2hunter2')).reason, /password or key/);
  assert.deepEqual((await api('flexPilotAddAppNote', 'Notes', 'use the Work folder')).notes.apps, [{ app: 'Notes', notes: ['use the Work folder'] }]);
  assert.equal((await api('flexPilotResetNotes')).summary, 'Cleared 1 app note.');
  // Nothing ran, so there is nothing to plan again.
  assert.deepEqual(await api('flexPilotReplay', 'missing'), { started: false, reason: 'that task is no longer in the history' });

  // A live call's routes: a call never gets Drive, and a refusal comes back as JSON for the model.
  assert.deepEqual(JSON.parse(await api('flexPilotCallTask', 'open the menu', 'drive', null)), { ok: false, error: 'mode must be one of background, guide, dry-run' });
  assert.match(JSON.parse(await api('flexPilotCallTask', 'open the menu', 'background', null)).error, /cannot see the screen/);
  assert.deepEqual(JSON.parse(await api('flexPilotCallStop')), { ok: true });
  await api('flexPilotCallEnded');
  assert.equal(await api('flexPilotState'), null);

  // The Crew's Stop goes through the Crew's own route and is handled by the host; with no run the
  // presence shows none.
  const crewAction = ipcMain._invokeHandlers?.get('crew:trigger-action');
  assert.ok(crewAction, 'crew:trigger-action is registered');
  assert.equal(await crewAction({ sender: S.win.webContents, senderFrame: S.win.webContents.mainFrame }, 'stop-flex-pilot'), true);
  assert.equal((await evaluate('window.agentApi.getVoicePresence()')).flexPilot, null);

  // The dialog opens from the command palette and guides the form.
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true }))`);
  await waitFor(async () => evaluate(`!!document.querySelector('[cmdk-input], input[placeholder*="earch"]')`), 'The palette did not open');
  await evaluate(`(() => { const input = document.querySelector('[cmdk-input], input[placeholder*="earch"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, 'Flex Pilot'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(300);
  assert.ok(await clickButton('Flex Pilot: do a task on this computer…') || await evaluate(`(() => { const el = [...document.querySelectorAll('[cmdk-item], [role="option"]')].find(e => e.textContent.includes('Flex Pilot')); el?.click(); return !!el; })()`), 'The palette lists Flex Pilot');
  await waitFor(async () => evaluate(`!!document.querySelector('[aria-label="Flex Pilot"]')`), 'The Flex Pilot dialog did not open');
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="Flex Pilot"] [aria-label="Type while speaking"]')`), true, 'The task can be spoken');
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="Before Flex Pilot can work"]')`), true, 'The dialog says what is missing');
  const startDisabled = () => evaluate(`[...document.querySelectorAll('[aria-label="Flex Pilot"] button')].find(b => b.textContent.trim() === 'Start')?.disabled ?? null`);
  assert.equal(await startDisabled(), true, 'Start waits for a task');
  const setField = (label, value, tag = 'HTMLTextAreaElement') => evaluate(`(() => { const el = document.querySelector('[aria-label=${JSON.stringify(label)}]'); const set = Object.getOwnPropertyDescriptor(window.${tag}.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(${JSON.stringify(tag === 'HTMLSelectElement' ? 'change' : 'input')}, { bubbles: true })); return true; })()`);
  await setField('What should Flex Pilot do?', 'Open the File menu');
  await waitFor(async () => (await startDisabled()) === false, 'Start is offered once there is a task');
  await setField('How Flex Pilot may act', 'drive', 'HTMLSelectElement');
  await waitFor(async () => evaluate(`document.body.innerText.includes('Let Flex Pilot move my pointer')`), 'Drive asks for consent');
  assert.equal(await startDisabled(), true, 'Drive waits for consent');
  await setField('How Flex Pilot may act', 'background', 'HTMLSelectElement');
  await waitFor(async () => (await startDisabled()) === false, 'Leaving Drive offers Start again');
  assert.ok(await clickButton('Start'), 'Start can be pressed');
  const alertText = () => evaluate(`document.querySelector('[aria-label="Flex Pilot"] [role="alert"]')?.textContent ?? ''`);
  try {
    await waitFor(async () => (await alertText()).includes('cannot see the screen'), 'The refusal is shown in the dialog');
  } catch (error) {
    // Say what the dialog showed instead, so a failure in a long run can be told apart.
    throw new Error(`${error.message}; the dialog showed: ${JSON.stringify(await alertText())}`);
  }
  await shot('flex-pilot-dialog');
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(async () => evaluate(`!document.querySelector('[aria-label="Flex Pilot"]')`), 'The dialog did not close');
  // The Flex Pilot shortcut opens the dialog aimed at the app that was in front.
  S.win.webContents.send('flex-pilot:summon', { app: 'Notes', listen: false });
  await waitFor(async () => evaluate(`document.querySelector('[aria-label="App to work in"]')?.value === 'Notes'`), 'The shortcut opens Flex Pilot aimed at the app in front');
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await waitFor(async () => evaluate(`!document.querySelector('[aria-label="Flex Pilot"]')`), 'The dialog did not close again');
  step('flex-pilot: the host refuses bad requests, protected apps, Drive from a call and a model that cannot see; the dialog opens from the palette, offers the microphone, says what is missing, asks consent before Drive and shows refusals; the shortcut opens it aimed at the app in front; the Crew can stop it');
}
