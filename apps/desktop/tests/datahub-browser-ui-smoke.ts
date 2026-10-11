import { verifyQualityUi } from './datahub-quality-smoke.js';
import { verifyScheduleUi } from './datahub-schedules-ui.js';
import { registerDataHubScheduleHandlers } from '../src/main/ipc/datahubScheduleHandlers.js';
import { DataHubScheduleRunner } from '../src/main/datahub/scheduleRunner.js';
import { verifyBrowserTabs } from './datahub-browser-tabs-smoke.js';
import { verifyTemplateBuilder } from './datahub-browser-builder-smoke.js';
import { verifyMaintenanceUi } from './datahub-browser-ui-maintenance.js';
import { verifyBrowserOverlayVisibility } from './datahub-browser-overlay-smoke.js';
import { ipcMain, type BrowserWindow, type WebContentsView } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { exportDatasetToFile } from '@flexcrew/core/services/datahub/exportService.js';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import type { TabTemplate } from '@flexcrew/core/types/datahub.js';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { registerDataHubHandlers } from '../src/main/ipc/datahubHandlers.js';
import { assertApplicationSender } from '../src/main/ipcSecurity.js';

interface UiScenario {
  window: BrowserWindow;
  view: WebContentsView;
  browser: DataHubBrowserService;
  url: string;
  dir: string;
  templates: TabTemplate[];
}
/** Yield to renderer updates between actual IPC-driven user interactions. */
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Verify catalog/browser workflows through the production renderer, preload, and IPC adapters. */
export async function verifyDataHubUi({
  window,
  view,
  browser,
  url,
  dir,
  templates,
}: UiScenario): Promise<void> {
  // Reset the deliberate manual pause/error from the preceding takeover test.
  await browser.control('chat-a', 'resume');
  // Mount the actual DataHub page with its real preload and browser pane.
  browser.hide();
  let uiActive = false;
  registerDataHubHandlers(
    (channel, handler) =>
      ipcMain.handle(channel, (event, ...args) => {
        assertApplicationSender(event);
        return handler(event, ...args);
      }),
    () =>
      uiActive
        ? { agentMode: 'datahub', sessionName: 'chat-a' }
        : { agentMode: 'cowork', sessionName: 'old-chat' },
    browser
  );
  const scheduleRunner = new DataHubScheduleRunner(getDatasetStore(), {
    port: {
      run: async () => {
        throw new Error('No scheduled replay in UI settings tests');
      },
      alert: () => {},
      changed: () => {},
    },
  });
  registerDataHubScheduleHandlers(
    (channel, handler) =>
      ipcMain.handle(channel, (event, ...args) => {
        assertApplicationSender(event);
        return handler(event, ...args);
      }),
    () => (uiActive ? { agentMode: 'datahub', sessionName: 'chat-a' } : null),
    () => scheduleRunner
  );
  ipcMain.handle('datahub:export-dataset', (_event, id: string, format: any) =>
    exportDatasetToFile(id, format, dir)
  );
  ipcMain.handle('agent:set-mode', async () => {
    await pause(600);
    uiActive = true;
    window.webContents.send('agent:state', { agentMode: 'datahub', sessionName: 'chat-a' });
    return { agentMode: 'datahub', sessionName: 'chat-a' };
  });
  ipcMain.handle('datahub:list-datasets', () => getDatasetStore().listDatasets());
  ipcMain.handle('datahub:list-templates', () => getDatasetStore().listTemplates());
  await window.loadFile(fileURLToPath(new URL('./datahub-browser.html', import.meta.url)));
  await pause(200);
  assert.equal(
    await window.webContents.executeJavaScript('window.agentApi.dataHubBrowserState("chat-a")'),
    null
  );
  assert.equal(
    await window.webContents.executeJavaScript(
      'window.agentApi.dataHubBrowserBounds("chat-a",{x:0,y:0,width:100,height:100})'
    ),
    null
  );
  await window.webContents.executeJavaScript('document.querySelector("#open-datahub").click()');
  await pause(100);
  assert.equal(
    await window.webContents.executeJavaScript(
      'document.querySelector("[data-navigation]").dataset.ready'
    ),
    'false'
  );
  assert.equal(
    await window.webContents.executeJavaScript(
      `!!document.querySelector('input[aria-label="Browser URL"]')`
    ),
    false
  );
  await pause(800);
  assert.equal(
    await window.webContents.executeJavaScript(
      `!!document.querySelector('input[aria-label="Browser URL"]')`
    ),
    true
  );
  assert.equal(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=alert]")?.textContent||""'
    ),
    ''
  );
  const chooseLayout = (label: string) =>
    window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(label)}).click()`
    );
  await chooseLayout('Browser only');
  await pause(150);
  assert.equal(
    await window.webContents.executeJavaScript(
      `document.querySelector('[title="Refresh Catalog"]').offsetParent===null`
    ),
    true
  );
  await chooseLayout('Catalog only');
  await pause(150);
  assert.equal(
    await window.webContents.executeJavaScript(
      `document.querySelector('input[aria-label="Browser URL"]').offsetParent===null`
    ),
    true
  );
  assert.equal(view.getVisible(), false);
  await chooseLayout('Both');
  await pause(150);
  assert.equal(view.getVisible(), true);
  await verifyBrowserOverlayVisibility(window, view, browser);
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label="Resize DataHub sidebar"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))`
  );
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label="Resize catalog and browser"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`
  );
  await pause(150);
  assert.equal(
    await window.webContents.executeJavaScript(
      `document.querySelector('[aria-label="Resize DataHub sidebar"]').getAttribute('aria-valuenow')`
    ),
    '47'
  );
  assert.equal(
    await window.webContents.executeJavaScript(
      `document.querySelector('[aria-label="Resize catalog and browser"]').getAttribute('aria-valuenow')`
    ),
    '35'
  );
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label="Collapse DataHub sidebar"]').click()`
  );
  await pause(150);
  assert.equal(view.getVisible(), false);
  await window.webContents.executeJavaScript(
    `document.querySelector('[aria-label="Expand DataHub sidebar"]').click()`
  );
  await pause(150);
  assert.equal(view.getVisible(), true);
  await browser.control('chat-a', 'pause');
  await chooseLayout('Catalog only');
  await pause(100);
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.includes('Web Extraction')).click()`
  );
  await pause(300);
  assert.equal(view.getVisible(), true);
  assert.equal(browser.state('chat-a').paused, false);
  assert.match(
    await window.webContents.executeJavaScript('document.documentElement.dataset.lastSent'),
    /Extract companies/
  );
  await browser.control('chat-a', 'resume');
  await browser.command('chat-a', { action: 'click', selector: '#reveal' });
  const catalog = getDatasetStore();
  catalog.saveTemplate({
    id: 'ui-template',
    name: 'Company template',
    sourceUrl: url,
    templates: [{ ...templates[0], initSteps: [{ id: 'settle', action: 'wait', wait: 300 }] }],
    schema: {},
    createdAt: '',
    updatedAt: '',
  });
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Refresh Catalog"]').click()`
  );
  await pause(150);
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.trim().startsWith('Templates (')).click()`
  );
  await pause(100);
  const clickRun = () =>
    window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Run template').click()`
    );
  const waitForRuns = async (count: number) => {
    const end = Date.now() + 5000;
    while (
      !catalog.listDatasets()[0] ||
      catalog.getRuns(catalog.listDatasets()[0].id).filter((run) => run.status === 'completed')
        .length < count
    ) {
      if (Date.now() > end)
        throw new Error(
          'Template button did not complete: ' +
            (await window.webContents.executeJavaScript(
              'document.querySelector("[role=alert]")?.textContent'
            ))
        );
      await pause(50);
    }
    await pause(100);
  };
  // Reproduce Run being clicked after hiding/showing the browser paused it.
  browser.pause('chat-a', 'hidden');
  await clickRun();
  await pause(50);
  assert.match(
    await window.webContents.executeJavaScript('document.body.innerText'),
    /Running template/
  );
  await waitForRuns(1);
  assert.equal(browser.state('chat-a').paused, false);
  assert.equal(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=alert]")?.textContent||""'
    ),
    ''
  );
  // Run must also leave the row preview and reattach the native page before replay.
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.trim().startsWith('Preview extracted rows')).click()`
  );
  await pause(200);
  assert.equal(browser.state('chat-a').paused, true);
  await clickRun();
  await waitForRuns(2);
  assert.equal(browser.state('chat-a').paused, false);
  assert.equal(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=alert]")?.textContent||""'
    ),
    ''
  );
  assert.equal(catalog.listDatasets().length, 1);
  assert.equal(catalog.listTemplates().length, 1);
  const saved = catalog.listDatasets()[0];
  assert.equal(catalog.getItems(saved.id).length, 2);
  assert.equal(catalog.getRuns(saved.id)[0].templateId, 'ui-template');
  assert.equal(catalog.getRuns(saved.id).length, 2);
  await pause(200);
  assert.match(
    await window.webContents.executeJavaScript(`document.body.innerText`),
    /Completed: 2 rows extracted/
  );
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.trim().startsWith('View template JSON')).click()`
  );
  await pause(150);
  assert.match(
    await window.webContents.executeJavaScript(
      `document.querySelector('[role="dialog"]').innerText`
    ),
    /company h2/
  );
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Close details"]').click()`
  );
  await pause(100);
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Open results').click()`
  );
  await pause(200);
  assert.match(
    await window.webContents.executeJavaScript(
      `document.querySelector('[role="dialog"]').innerText`
    ),
    /Alpha/
  );
  assert.match(
    await window.webContents.executeJavaScript(
      `document.querySelector('[role="dialog"]').innerText`
    ),
    /Beta/
  );
  writeFileSync(join(dir, 'dataset-view.png'), (await window.capturePage()).toPNG());
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent==='Compare runs').click()`
  );
  await pause(100);
  await window.webContents.executeJavaScript(
    `(()=>{const select=document.querySelector('[aria-label="Compare identity field"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'name');select.dispatchEvent(new Event('change',{bubbles:true}));})()`
  );
  await pause(200);
  assert.match(
    await window.webContents.executeJavaScript(
      `document.querySelector('[aria-label="Run comparison"]').innerText`
    ),
    /Changed \(0\)/
  );
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent==='Records').click()`
  );
  await pause(100);

  const viewData = await window.webContents.executeJavaScript(
    `window.agentApi.getDataHubDataset('${saved.id}')`
  );
  assert.equal(viewData.total, 2);
  assert.equal(viewData.runs.length, 2);
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Close details"]').click()`
  );
  await pause(200);
  await verifyScheduleUi(window, view, (active) => {
    uiActive = active;
  });
  await verifyQualityUi(window, view, 'ui-template', (active) => {
    uiActive = active;
  });
  await verifyMaintenanceUi(window, view, browser, url, saved.id, dir);
  const uiPath = join(dir, 'datahub-ui.png');
  writeFileSync(uiPath, (await window.capturePage()).toPNG());
  writeFileSync(join(dir, 'native-browser.png'), (await view.webContents.capturePage()).toPNG());
  // Export reports a path locally and must not dispatch another agent request.
  const lastSent = await window.webContents.executeJavaScript(
    'document.documentElement.dataset.lastSent'
  );
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.trim().startsWith('Datasets (')).click()`
  );
  await pause(100);
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='CSV').click()`
  );
  await pause(200);
  assert.equal(
    await window.webContents.executeJavaScript('document.documentElement.dataset.lastSent'),
    lastSent
  );
  assert.match(
    await window.webContents.executeJavaScript('document.body.innerText'),
    /Exported to/
  );
  const exportPath = await exportDatasetToFile(saved.id, 'csv', dir);
  assert.match(readFileSync(exportPath, 'utf8'), /Alpha/);
  // Cancel cannot mutate storage; confirmed deletion removes only the chosen dataset.
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Delete dataset"]').click()`
  );
  await pause(100);
  assert.match(
    await window.webContents.executeJavaScript(
      'document.querySelector("[role=alertdialog]").innerText'
    ),
    /Delete dataset/
  );
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('[role=alertdialog] button')].find(button=>button.textContent==='Cancel').click()`
  );
  assert(catalog.getDataset(saved.id));
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Delete dataset"]').click()`
  );
  await pause(100);
  await window.webContents.executeJavaScript(
    `[...document.querySelectorAll('[role=alertdialog] button')].find(button=>button.textContent==='Delete').click()`
  );
  await pause(200);
  assert.equal(catalog.getDataset(saved.id), null);
  assert.equal(catalog.listTemplates().length, 1);
  await verifyTemplateBuilder(window, view, browser, url, dir);
  await verifyBrowserTabs(window, view, browser, url, dir);
  console.log('UI screenshot: ' + uiPath);
}
