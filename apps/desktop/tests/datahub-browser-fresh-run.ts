import assert from 'node:assert/strict';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { registerDataHubHandlers } from '../src/main/ipc/datahubHandlers.js';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import {
  getDataHubBrowserBridge,
  setDataHubBrowserBridge,
} from '@flexcrew/core/services/datahub/browserBridge.js';

/** A first-ever Run must be cancellable while opening its URL, before any DOM exists. */
export async function verifyFreshRunCancellation(
  window: BrowserWindow,
  url: string
): Promise<void> {
  const browser = new DataHubBrowserService();
  const previousBridge = getDataHubBrowserBridge();
  const store = getDatasetStore();
  const routes = new Map<string, (event: IpcMainInvokeEvent, ...args: any[]) => any>();
  browser.attachWindow(window);
  setDataHubBrowserBridge(browser);
  const name = 'fresh-supervised-run';
  const templateId = 'fresh-cancellation-template';
  store.saveTemplate({
    id: templateId,
    name: 'Fresh cancellation fixture',
    sourceUrl: url + '/never',
    templates: [
      {
        tab: 'main',
        initSteps: [],
        perPageSteps: [
          { id: 'names', action: 'data', object_type: 'css', object: 'h1', key: 'name' },
        ],
      },
    ],
    schema: {},
    createdAt: '',
    updatedAt: '',
  });
  registerDataHubHandlers(
    (channel, handler) => routes.set(channel, handler),
    () => ({ agentMode: 'datahub', sessionName: name }),
    browser
  );
  try {
    browser.setBounds(name, { x: 0, y: 100, width: 550, height: 550 });
    assert.equal(browser.state(name).open, false);
    const running = routes.get('datahub:run-template')!({} as IpcMainInvokeEvent, name, templateId);
    const cancelled = assert.rejects(running, /cancelled|interrupted|stopped/);
    const deadline = Date.now() + 5000;
    while (!browser.state(name).loading) {
      if (Date.now() >= deadline) throw new Error('Fresh run did not begin loading');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await routes.get('datahub:browser-control')!({} as IpcMainInvokeEvent, name, 'cancel-run');
    await cancelled;
    const dataset = store.findDatasetByTemplate(templateId)!;
    assert.equal(store.getRuns(dataset.id)[0].status, 'cancelled');
    assert.equal(browser.state(name).execution?.status, 'cancelled');
    assert.equal(store.getItems(dataset.id).length, 0);
    store.deleteDataset(dataset.id);
    console.log(
      'PASS: first-run navigation cancellation through the production run/control handlers'
    );
  } finally {
    browser.dispose();
    store.deleteTemplate(templateId);
    setDataHubBrowserBridge(previousBridge);
  }
}
