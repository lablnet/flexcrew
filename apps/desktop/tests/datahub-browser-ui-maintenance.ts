import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserWindow, WebContentsView } from 'electron';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import { saveVerifiedTemplate } from '@flexcrew/core/services/datahub/templateService.js';
import { withDataHubBrowserContext } from '@flexcrew/core/services/datahub/browserBridge.js';

/** Poll asynchronous renderer/IPC state without allowing a test to wait indefinitely. */
async function until(test: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const end = Date.now() + 5000;
  while (!(await test())) {
    if (Date.now() >= end) throw new Error('Timed out waiting for ' + label);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
/** Exercise handoff controls, cancellation, version inspection and repair decisions through real preload IPC. */
export async function verifyMaintenanceUi(
  window: BrowserWindow,
  view: WebContentsView,
  browser: DataHubBrowserService,
  url: string,
  datasetId: string,
  outputDirectory: string
): Promise<void> {
  const catalog = getDatasetStore();
  /** Click a visible app control by its user-facing label. */
  const click = (text: string) =>
    window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(button=>button.textContent.trim().startsWith(${JSON.stringify(text)})).click()`
    );
  const handoff = browser.command('chat-a', { action: 'navigate', url: url + '/otp' });
  await until(() => !!browser.state('chat-a').handoff, 'UI handoff');
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes(
        'Sign-in needed'
      ),
    'visible handoff banner'
  );
  await until(
    async () =>
      (await window.webContents.executeJavaScript(
        `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Browser only')?.getAttribute('aria-pressed')`
      )) === 'true',
    'expanded handoff browser'
  );
  assert(
    view.getBounds().height >= 180,
    'The human must have room to interact with the login page'
  );
  writeFileSync(join(outputDirectory, 'handoff-ui.png'), (await window.capturePage()).toPNG());
  await click('I’m signed in');
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes(
        'still visible'
      ),
    'premature continuation error'
  );
  await view.webContents.executeJavaScript(
    'document.querySelector("input").value="test-only-code";document.querySelector("form").requestSubmit()'
  );
  await until(
    () => view.webContents.getTitle() === 'Signed in' && !view.webContents.isLoadingMainFrame(),
    'OTP redirect'
  );
  await click('I’m signed in');
  await handoff;
  assert.equal(browser.state('chat-a').handoff, undefined);
  await until(
    async () =>
      (await window.webContents.executeJavaScript(
        `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Both')?.getAttribute('aria-pressed')`
      )) === 'true',
    'restored handoff layout'
  );

  const slow = catalog.getTemplate('ui-template')!;
  catalog.saveTemplate({
    ...slow,
    templates: [{ ...slow.templates[0], initSteps: [{ id: 'slow', action: 'wait', wait: 1500 }] }],
    updatedAt: new Date().toISOString(),
  });
  await click('Templates (');
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Refresh Catalog"]').click()`
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  await click('Run StepWright');
  await until(() => browser.state('chat-a').execution?.status === 'running', 'UI run progress');
  assert.match(
    await window.webContents.executeJavaScript(
      'window.agentApi.runDataHubTemplate("chat-a","ui-template").catch(error=>error.message)'
    ),
    /already active/
  );
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes(
        'Cancel run'
      ),
    'cancel control'
  );
  await click('Cancel run');
  await until(
    () => catalog.getRuns(datasetId)[0]?.status === 'cancelled',
    'persisted cancellation'
  );
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes('Retry run'),
    'retry control'
  );
  assert.equal(catalog.getItems(datasetId).length, 2);

  // A new explicit repair request resumes control after the preceding user cancellation.
  await browser.control('chat-a', 'resume');
  // Validate a real candidate before offering it in the review UI.
  const current = catalog.getTemplate('ui-template')!;
  const repair = await withDataHubBrowserContext('chat-a', undefined, () =>
    saveVerifiedTemplate({
      template_id: current.id,
      name: 'Reviewed company template',
      url,
      templates: [{ ...current.templates[0], initSteps: [] }],
    })
  );
  assert.equal(repair.status, 'pending_review');
  assert.equal(catalog.getTemplate(current.id)?.name, 'Company template');
  const before = catalog.templateHistory.versions(current.id).length;
  await click('View template JSON');
  await until(
    async () =>
      (
        await window.webContents.executeJavaScript(
          'document.querySelector("[role=dialog]")?.innerText||""'
        )
      ).includes('Verified proposal'),
    'repair preview'
  );
  assert.match(
    await window.webContents.executeJavaScript('document.querySelector("[role=dialog]").innerText'),
    /Alpha/
  );
  assert.match(
    await window.webContents.executeJavaScript(
      'window.agentApi.reviewDataHubTemplate("old-chat",' +
        JSON.stringify(repair.review!.id) +
        ',"approve").catch(error=>error.message)'
    ),
    /not active/
  );
  writeFileSync(
    join(outputDirectory, 'repair-review-ui.png'),
    (await window.capturePage()).toPNG()
  );
  await click('Approve replacement');
  await until(
    () => catalog.getTemplate(current.id)?.name === 'Reviewed company template',
    'approved repair'
  );
  assert.equal(catalog.templateHistory.versions(current.id).length, before + 1);
  await until(
    async () =>
      (
        await window.webContents.executeJavaScript(
          'document.querySelector("[role=dialog]").innerText'
        )
      ).includes('No pending repairs'),
    'resolved review'
  );
  const originalVersion = catalog.templateHistory.versions(current.id).at(-1)!;
  await window.webContents.executeJavaScript(
    `(()=>{const select=document.querySelector('[aria-label="Template version"]');select.value=${JSON.stringify(originalVersion.id)};select.dispatchEvent(new Event('change',{bubbles:true}));})()`
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.match(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=dialog] pre").textContent'
    ),
    /300/
  );
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Close details"]').click()`
  );
  await until(() => !browser.state('chat-a').paused, 'visible browser after review');

  const approved = catalog.getTemplate(current.id)!;
  const rejected = await withDataHubBrowserContext('chat-a', undefined, () =>
    saveVerifiedTemplate({
      template_id: current.id,
      name: 'Do not apply',
      url,
      templates: approved.templates,
    })
  );
  await click('View template JSON');
  await until(
    async () =>
      (
        await window.webContents.executeJavaScript(
          'document.querySelector("[role=dialog]")?.innerText||""'
        )
      ).includes('Do not apply'),
    'second proposal'
  );
  await click('Reject repair');
  await until(
    () => catalog.templateHistory.getReview(rejected.review!.id)?.status === 'rejected',
    'rejected repair'
  );
  assert.equal(catalog.getTemplate(current.id)?.name, 'Reviewed company template');
  assert.equal(catalog.templateHistory.versions(current.id).length, before + 1);
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Close details"]').click()`
  );
  console.log(
    'PASS: UI login handoff, cancellation/retry, duplicate-run guard, repair preview, approval/rejection, version history and stale-chat protection'
  );
}
