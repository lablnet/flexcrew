import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import type { BrowserWindow, WebContentsView } from 'electron';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';

/** Exercise schedule settings, source-field validation, collapse coverage, removal confirmation and the inbox through real preload IPC. */
export async function verifyScheduleUi(
  window: BrowserWindow,
  view: WebContentsView,
  setDataHubActive: (active: boolean) => void
): Promise<void> {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 150));
  const click = (label: string) =>
    window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(label)})).click()`
    );
  await click('Templates (');
  await pause();
  await click('Schedule runs');
  await pause();
  assert.equal(view.getVisible(), false, 'Settings must cover the native browser');
  writeFileSync('/private/tmp/datahub-schedule-ui.png', (await window.capturePage()).toPNG());
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Unique record identity/
  );
  await window.webContents.executeJavaScript(
    `(()=>{const dialog=document.querySelector('[role=dialog]');const select=[...dialog.querySelectorAll('select')].at(-1);Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'name');select.dispatchEvent(new Event('change',{bubbles:true}));dialog.querySelector('input[type=checkbox]').click();})()`
  );
  await click('Save schedule');
  await pause();
  const schedule = getDatasetStore().schedules.list()[0];
  assert(schedule);
  assert.equal(schedule.enabled, false);
  assert.equal(schedule.keyField, 'name');
  assert.equal(view.getVisible(), true);
  setDataHubActive(false);
  await window.webContents.executeJavaScript(
    'document.querySelector("#test-open-scheduled").click()'
  );
  await pause();
  assert.match(await window.webContents.executeJavaScript('document.body.innerText'), /1 task/);
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label^="Edit schedule"]').focus()`
  );
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(
    await window.webContents.executeJavaScript(
      `getComputedStyle(document.querySelector('[aria-label^="Edit schedule"]').parentElement).opacity`
    ),
    '1',
    'Keyboard focus reveals schedule actions'
  );
  writeFileSync('/private/tmp/datahub-schedule-card.png', (await window.capturePage()).toPNG());
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label^="Delete schedule"]').click()`
  );
  await pause();
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Delete schedule/
  );
  assert.equal(
    await window.webContents.executeJavaScript('document.querySelector("#schedule-title")'),
    null,
    'Delete must not open the edit popup'
  );
  await click('Cancel');
  await pause();
  assert.equal(getDatasetStore().schedules.list().length, 1);
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label^="Run schedule"]').click()`
  );
  const deadline = Date.now() + 5000;
  while (getDatasetStore().schedules.get(schedule.id)?.lastStatus !== 'error') {
    assert(Date.now() < deadline, 'Run action must reach the existing scheduler');
    await pause();
  }
  assert.equal(
    await window.webContents.executeJavaScript('document.querySelectorAll("[role=dialog]").length'),
    0,
    'Run must not open settings'
  );
  const rejectedRebind = await window.webContents.executeJavaScript(
    `window.agentApi.saveDataHubSchedule('chat-a',${JSON.stringify({ ...schedule, useCurrentSession: true, expectedUpdatedAt: schedule.updatedAt })}).then(()=>false,error=>error.message.includes('not active'))`
  );
  assert.equal(
    rejectedRebind,
    true,
    'Global management must not rebind browser sessions without an active DataHub chat'
  );
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label^="Edit schedule"]').click()`
  );
  await pause();
  assert(
    !String(
      await window.webContents.executeJavaScript(
        'document.querySelector("[role=dialog]").innerText'
      )
    ).includes("Use this chat's browser login")
  );
  await window.webContents.executeJavaScript(
    `(()=>{const input=document.querySelector('[role=dialog] input[type=time]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'10:15');input.dispatchEvent(new Event('change',{bubbles:true}));})()`
  );
  await click('Save schedule');
  await pause();
  assert.equal(getDatasetStore().schedules.list().length, 1);
  assert.equal(getDatasetStore().schedules.get(schedule.id)?.time, '10:15');
  assert.equal(getDatasetStore().schedules.get(schedule.id)?.sessionName, 'chat-a');
  assert.match(await window.webContents.executeJavaScript('document.body.innerText'), /10:15/);
  setDataHubActive(true);
  await window.webContents.executeJavaScript(
    'document.querySelector("#test-return-datahub").click()'
  );
  await pause();
  await click('Templates (');
  await pause();
  assert.match(
    await window.webContents.executeJavaScript('document.body.innerText'),
    /Edit schedule/
  );
  await click('Edit schedule');
  await pause();
  assert.equal(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=dialog] input[type=time]").value'
    ),
    '10:15'
  );
  await click('Remove schedule');
  await pause();
  assert.match(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=alertdialog]").innerText'
    ),
    /records are kept/
  );
  await click('Keep schedule');
  assert.equal(getDatasetStore().schedules.list().length, 1);
  await click('Close');
  await pause();
  setDataHubActive(false);
  await window.webContents.executeJavaScript(
    'document.querySelector("#test-open-scheduled").click()'
  );
  await pause();
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label^="Delete schedule"]').click()`
  );
  await pause();
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('[role=dialog] button')].find(button=>button.textContent.trim()==='Delete').click()`
  );
  await pause();
  assert.equal(getDatasetStore().schedules.list().length, 0);
  assert.equal(
    getDatasetStore().listTemplates().length,
    1,
    'Deleting a schedule keeps its template'
  );
  assert.equal(getDatasetStore().listDatasets().length, 1, 'Deleting a schedule keeps its dataset');
  setDataHubActive(true);
  await window.webContents.executeJavaScript(
    'document.querySelector("#test-return-datahub").click()'
  );
  await pause();
  await click('Alerts (');
  await pause();
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /No alerts yet/
  );
  await click('Close');
  await pause();
  console.log(
    'PASS: unified Scheduled/DataHub catalog, shared schedule ID, cross-screen edits, source-session guard, removal confirmation and alerts'
  );
}
