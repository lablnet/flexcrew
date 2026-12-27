import { verifyComparisonWorker } from './comparison-worker-smoke.js';
import { verifyScheduledRuns } from './datahub-schedules-smoke.js';
import { verifyTabLifecycle } from './datahub-browser-tabs-smoke.js';
import { currentBuilderFixture } from './datahub-browser-builder-smoke.js';
import { verifyFreshRunCancellation } from './datahub-browser-fresh-run.js';
import { serveWorkflowFixture, verifyBrowserWorkflows } from './datahub-browser-workflow-smoke.js';
import { evaluateBrowserDocument, runBrowserDom } from '../src/main/browser/datahubDocument.js';
import { verifyDataHubProxy } from './datahub-browser-proxy-smoke.js';
import { inputFixture, verifyBrowserInput } from './datahub-browser-input-smoke.js';
import { verifyDataHubUi } from './datahub-browser-ui-smoke.js';
import { app, BrowserWindow, type WebContentsView } from 'electron';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { configureBrowserNetwork } from '../src/main/browser/browserNetwork.js';
import { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { assertApplicationSender, trustApplicationContents } from '../src/main/ipcSecurity.js';
import { setDataHubBrowserBridge } from '@flexcrew/core/services/datahub/browserBridge.js';
import { DatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import type { TabTemplate } from '@flexcrew/core/types/datahub.js';

configureBrowserNetwork(app);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const dir = mkdtempSync(join(tmpdir(), 'datahub-browser-smoke-'));
app.setPath('userData', join(dir, 'user-data'));
process.env.FLEXCREW_HOME = join(dir, 'flexcrew-home');
const server = createServer((req, res) => {
  if (serveWorkflowFixture(req, res)) return;
  if (req.url === '/builder') {
    res.setHeader('Content-Type', 'text/html');
    res.end(currentBuilderFixture());
    return;
  }
  if (req.url === '/alpha' || req.url === '/gamma') {
    const company = req.url === '/alpha' ? 'Alpha' : 'Gamma';
    res.setHeader('Content-Type', 'text/html');
    res.end(
      `<!doctype html><title>${company} details</title><h1>${company}</h1><p id="description">${company} builds useful software.</p>`
    );
    return;
  }
  if (req.url === '/input') {
    res.setHeader('Content-Type', 'text/html');
    res.end(inputFixture);
    return;
  }
  if (req.url === '/never') return;
  if (req.url === '/slow-image') {
    setTimeout(() => {
      res.setHeader('Content-Type', 'image/png');
      res.end();
    }, 4000);
    return;
  }
  if (req.url === '/slow') {
    res.setHeader('Content-Type', 'text/html');
    res.end(
      '<!doctype html><title>Slow resource fixture</title><h1>Document ready</h1><img src="/slow-image">'
    );
    return;
  }
  if (req.url === '/delayed') {
    setTimeout(() => {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>Delayed document</title><h1>Arrived</h1>');
    }, 600);
    return;
  }
  res.setHeader('Content-Type', 'text/html');
  res.end(
    req.url === '/second'
      ? '<h1 id="second">Second page</h1>'
      : `<!doctype html><title>DataHub fixture</title>
    <button id="reveal" onclick="document.querySelector('#cards').hidden=false">Reveal companies</button>
    <input id="search" value="initial"><textarea id="notes"></textarea><input id="password" type="password" value="secret">
    <select id="session"><option value="56">2026 - Fifty-sixth</option><option value="57">2026 - Fifty-seventh</option><option value="58" label="2027 - Fifty-eighth">Upcoming session</option><option value="59" disabled>2028 - Disabled</option></select>
    <script>window.sessionChanges = []; document.querySelector('#session').addEventListener('change', (e) => window.sessionChanges.push(e.target.value));</script>
    <a id="link" href="/second">Second page</a>
    <div id="cards" hidden><article class="company"><h2>Alpha</h2><span class="price">$10</span></article><article class="company"><h2>Beta</h2><span class="price">$20</span></article></div>`
  );
});
const browser = new DataHubBrowserService();
setDataHubBrowserBridge(browser);
let window: BrowserWindow;
/** Run native browser scenarios, then renderer workflows, and always release test resources. */
async function main() {
  try {
    await app.whenReady();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as { port: number };
    const url = `http://127.0.0.1:${address.port}`;
    window = new BrowserWindow({
      width: 1100,
      height: 800,
      show: false,
      webPreferences: {
        backgroundThrottling: false,
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false,
        preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      },
    });
    await window.loadURL('about:blank');
    trustApplicationContents(window.webContents);
    browser.attachWindow(window);
    window.showInactive();
    browser.setBounds('chat-a', { x: 500, y: 100, width: 550, height: 600 });
    if (process.env.FLEXCREW_COMPARISON_ONLY) {
      await verifyComparisonWorker(window);
      return;
    }
    if (process.env.FLEXCREW_SCHEDULE_ONLY) {
      await verifyScheduledRuns(window, browser);
      return;
    }
    if (process.env.FLEXCREW_BROWSER_PROXY_ONLY) {
      await verifyDataHubProxy(window);
      return;
    }
    if (process.env.FLEXCREW_BROWSER_INPUT_ONLY) {
      await browser.command('chat-a', { action: 'navigate', url });
      await verifyBrowserInput(browser, window.contentView.children[0] as WebContentsView, url);
      console.log('PASS: native browser input');
      return;
    }
    if (process.env.FLEXCREW_BROWSER_WORKFLOW_ONLY) {
      await browser.command('chat-a', { action: 'navigate', url });
      await verifyBrowserWorkflows(browser, window.contentView.children[0] as WebContentsView, url);
      return;
    }
    if (process.env.FLEXCREW_BROWSER_TAB_LIFECYCLE_ONLY) {
      await verifyTabLifecycle(window);
      return;
    }
    if (process.env.FLEXCREW_BROWSER_UI_ONLY) {
      await browser.command('chat-a', { action: 'navigate', url });
      const view = window.contentView.children[0] as WebContentsView;
      const templates: TabTemplate[] = [
        {
          tab: 'companies',
          initSteps: [],
          perPageSteps: [
            { id: 'name', action: 'data', object_type: 'css', object: '.company h2', key: 'name' },
            {
              id: 'price',
              action: 'data',
              object_type: 'css',
              object: '.company .price',
              key: 'price',
            },
          ],
        },
      ];
      await verifyDataHubUi({ window, view, browser, url, dir, templates });
      browser.close('chat-a');
      await window.loadURL('about:blank');
      await verifyTabLifecycle(window);
      console.log('PASS: complete DataHub UI, linked builder, native tabs and tab lifecycle');
      return;
    }
    // Reproduce the first command racing with a transient layout hide/show.
    const initialNavigation = browser.command('chat-a', { action: 'navigate', url });
    browser.setBounds('chat-a', null);
    browser.setBounds('chat-a', { x: 500, y: 100, width: 550, height: 600 });
    await initialNavigation;
    assert.equal(browser.state('chat-a').paused, false);
    assert.equal(browser.state('chat-a').url, url + '/');
    const slowStart = Date.now();
    const slowPage = (await browser.command('chat-a', {
      action: 'navigate',
      url: url + '/slow',
    })) as any;
    assert.equal(slowPage.title, 'Slow resource fixture');
    assert(Date.now() - slowStart < 3500, 'Slow images should not block a usable document');
    assert.equal(browser.state('chat-a').loading, true);
    const delayed = (await browser.command('chat-a', {
      action: 'navigate',
      url: url + '/delayed',
    })) as any;
    assert.equal(delayed.title, 'Delayed document');
    const slowAbort = new AbortController();
    const pendingNavigation = browser.command(
      'chat-a',
      { action: 'navigate', url: url + '/never' },
      slowAbort.signal
    );
    setTimeout(() => slowAbort.abort(), 100);
    await assert.rejects(pendingNavigation, /paused|interrupted/);
    await browser.control('chat-a', 'resume');
    const first = (await browser.command('chat-a', { action: 'navigate', url })) as any;
    assert.equal(first.title, 'DataHub fixture');
    const screenshot = (await browser.command('chat-a', { action: 'screenshot' })) as any;
    assert.equal(screenshot.kind, 'screenshot');
    assert.match(screenshot.dataUrl, /^data:image\/png;base64,/);
    assert.equal(
      Buffer.from(screenshot.dataUrl.split(',')[1], 'base64').subarray(0, 8).toString('hex'),
      '89504e470d0a1a0a'
    );
    assert(screenshot.width > 0 && screenshot.width <= 1600);
    assert(screenshot.height > 0 && screenshot.height <= 1200);
    assert.equal(screenshot.url, url + '/');
    const view = window.contentView.children[0] as WebContentsView;
    assert.equal(
      await view.webContents.executeJavaScript('typeof require + ":" + typeof window.agentApi'),
      'undefined:undefined'
    );
    const appFrame = { url: 'file:///app/index.html' };
    assert.throws(
      () =>
        assertApplicationSender({
          sender: view.webContents,
          senderFrame: view.webContents.mainFrame,
        } as any),
      /application main frame/
    );
    assert.doesNotThrow(() =>
      // The test window shows about:blank here; the guard also requires one of the app's own pages.
      assertApplicationSender({
        sender: { id: window.webContents.id, mainFrame: appFrame },
        senderFrame: appFrame,
      } as any)
    );
    const reveal = first.nodes.find((node: any) => node.selector === '#reveal');
    await browser.command('chat-a', {
      action: 'click',
      ref: reveal.ref,
      snapshot_id: first.snapshot_id,
    });
    await browser.command('chat-a', { action: 'fill', selector: '#search', value: 'Acme' });
    assert.equal(
      await view.webContents.executeJavaScript('document.querySelector("#search").value'),
      'Acme'
    );
    // A native dropdown cannot be driven by clicks or keys, so fill picks by visible text or value.
    const readSession = () =>
      view.webContents.executeJavaScript(
        '[document.querySelector("#session").value, window.sessionChanges.join(",")]'
      );
    const beforeSelection = (await browser.command('chat-a', { action: 'snapshot' })) as any;
    const dropdown = beforeSelection.nodes.find((node: any) => node.selector === '#session');
    assert.equal(dropdown.action, 'fill');
    assert.deepEqual(dropdown.selectedLabels, ['2026 - Fifty-sixth']);
    const label = dropdown.optionLabels.find((option: string) => option.startsWith('2027'));
    assert.equal(label, '2027 - Fifty-eighth');
    const afterSelection = (await browser.command('chat-a', {
      action: dropdown.action,
      ref: dropdown.ref,
      snapshot_id: beforeSelection.snapshot_id,
      value: label,
    })) as any;
    const updated = afterSelection.nodes.find((node: any) => node.selector === '#session');
    assert.deepEqual(updated.selectedLabels, [label]);
    assert.deepEqual(await readSession(), ['58', '58']);
    await browser.command('chat-a', { action: 'fill', selector: '#session', value: '56' });
    assert.deepEqual(await readSession(), ['56', '58,56']);
    await assert.rejects(
      browser.command('chat-a', { action: 'fill', selector: '#session', value: '2028' }),
      /No enabled option matches "2028".*2027 - Fifty-eighth/
    );
    assert.deepEqual(await readSession(), ['56', '58,56']);
    // Arguments must survive serialization literally, never become executable page code.
    const literalInput = [
      '"}); globalThis.__datahubInjected = true; //',
      '\n',
      '` ${literal}',
    ].join('');
    await browser.command('chat-a', { action: 'fill', selector: '#notes', value: literalInput });
    const literalValues = await runBrowserDom(view.webContents, 'extract', {
      locator: { type: 'id', value: 'notes' },
      dataType: 'value',
    });
    assert.deepEqual(literalValues, [literalInput]);
    assert.equal(
      await evaluateBrowserDocument(view.webContents, 'globalThis.__datahubInjected'),
      undefined
    );
    await assert.rejects(
      browser.command('chat-a', {
        action: 'click',
        ref: reveal.ref,
        snapshot_id: first.snapshot_id,
      }),
      /Stale snapshot/
    );
    const templates: TabTemplate[] = [
      {
        tab: 'companies',
        initSteps: [],
        perPageSteps: [
          { id: 'name', action: 'data', object_type: 'css', object: '.company h2', key: 'name' },
          {
            id: 'price',
            action: 'data',
            object_type: 'css',
            object: '.company .price',
            key: 'price',
          },
        ],
      },
    ];
    const rows = await browser.execute('chat-a', templates);
    assert.deepEqual(rows, [
      { name: 'Alpha', price: '$10' },
      { name: 'Beta', price: '$20' },
    ]);
    assert.equal(browser.state('chat-a').preview.length, 2);
    // Explicitly indexed foreach follows the local StepWright contract.
    const loop = await browser.execute('chat-a', [
      {
        tab: 'loop',
        initSteps: [],
        perPageSteps: [
          {
            id: 'companies',
            action: 'foreach',
            object_type: 'css',
            object: '.company',
            subSteps: [
              {
                id: 'name',
                action: 'data',
                object_type: 'css',
                object: '.company:nth-of-type({{i_plus1}}) h2',
                key: 'name',
              },
            ],
          },
        ],
      },
    ]);
    assert.deepEqual(loop, [{ name: 'Alpha' }, { name: 'Beta' }]);
    await assert.rejects(
      browser.execute('chat-a', [
        {
          tab: 'secret',
          initSteps: [],
          perPageSteps: [
            {
              id: 'secret',
              action: 'data',
              object_type: 'css',
              object: '#password',
              data_type: 'value',
              key: 'secret',
            },
          ],
        },
      ]),
      /Sensitive input/
    );
    await browser.control('chat-a', 'record');
    await browser.command('chat-a', { action: 'fill', selector: '#search', value: 'recorded' });
    await browser.control('chat-a', 'stop-recording');
    assert(
      browser.state('chat-a').recordedTemplates[0].initSteps.some((step) => step.action === 'input')
    );
    const pending = browser.command('chat-a', { action: 'wait', milliseconds: 2000 });
    await pause(50);
    await browser.control('chat-a', 'pause');
    await assert.rejects(pending, /paused|interrupted/);
    await assert.rejects(browser.command('chat-a', { action: 'snapshot' }), /paused|interrupted/);
    await assert.rejects(browser.command('chat-a', { action: 'screenshot' }), /paused|interrupted/);
    await browser.control('chat-a', 'resume');
    const controller = new AbortController();
    const abort = browser.command(
      'chat-a',
      { action: 'wait', milliseconds: 2000 },
      controller.signal
    );
    await pause(50);
    controller.abort();
    await assert.rejects(abort, /paused|interrupted/);
    await browser.control('chat-a', 'resume');
    browser.hide();
    await assert.rejects(browser.command('chat-a', { action: 'snapshot' }), /must be visible/);
    browser.setBounds('chat-a', { x: 400, y: 80, width: 600, height: 650 });
    assert.equal(browser.state('chat-a').paused, false);
    await browser.command('chat-a', { action: 'snapshot' });
    assert.equal(
      await view.webContents.executeJavaScript('document.querySelector("#search").value'),
      'recorded'
    );
    // A small screen makes the window shorter than asked, and the page is kept inside it.
    assert.deepEqual(view.getBounds(), { x: 400, y: 80, width: 600, height: Math.min(650, window.getContentSize()[1] - 80) });
    // Agent navigation clicks must stay visible and must not trigger manual takeover.
    await browser.command('chat-a', { action: 'click', selector: '#link' });
    assert(browser.state('chat-a').url.endsWith('/second'));
    assert.equal(browser.state('chat-a').paused, false);
    await assert.rejects(
      browser.command('chat-a', { action: 'navigate', url: 'file:///etc/passwd' }),
      /HTTP/
    );
    await browser.command('chat-a', { action: 'navigate', url });
    await verifyBrowserInput(browser, view, url);
    await verifyBrowserWorkflows(browser, view, url);
    // Native trusted mouse input triggers manual takeover, unlike agent .click().
    view.webContents.sendInputEvent({
      type: 'mouseDown',
      x: 30,
      y: 15,
      button: 'left',
      clickCount: 1,
    });
    view.webContents.sendInputEvent({
      type: 'mouseUp',
      x: 30,
      y: 15,
      button: 'left',
      clickCount: 1,
    });
    await pause(500);
    assert.equal(browser.state('chat-a').paused, true);
    browser.hide();
    browser.setBounds('chat-a', { x: 400, y: 80, width: 600, height: 650 });
    assert.equal(browser.state('chat-a').pauseReason, 'manual');
    await assert.rejects(browser.command('chat-a', { action: 'snapshot' }), /paused|interrupted/);
    // Electron's built-in SQLite fallback must support nested catalog/item transactions.
    const store = new DatasetStore(join(dir, 'catalog.sqlite'));
    store.transaction(() => {
      store.saveDataset({ id: 'ds', name: 'Companies', schema: {}, createdAt: '', updatedAt: '' });
      store.saveItems(
        rows.map((data, index) => ({
          id: `item-${index}`,
          datasetId: 'ds',
          runId: 'run',
          data,
          createdAt: '',
        }))
      );
    });
    assert.equal(store.getItems('ds').length, 2);
    store.close();
    if (process.env.FLEXCREW_BROWSER_TEST_URL) {
      window.hide(); // Keep the optional network check independent of desktop mouse input.
      await browser.control('chat-a', 'resume');
      const external = (await browser.command('chat-a', {
        action: 'navigate',
        url: process.env.FLEXCREW_BROWSER_TEST_URL,
      })) as any;
      assert(external.text.length > 0);
      console.log('PASS: external HTTPS navigation ' + external.url);
      await browser.command('chat-a', { action: 'navigate', url });
      window.showInactive();
    }
    window.blur();
    await verifyDataHubUi({ window, view, browser, url, dir, templates });
    const destroyed = new Promise<void>((resolve) =>
      view.webContents.once('destroyed', () => resolve())
    );
    browser.close('chat-a');
    assert.equal(browser.state('chat-a').open, false);
    await destroyed;
    await assert.rejects(browser.command('chat-a', { action: 'snapshot' }), /was closed/);
    assert.equal(view.webContents.isDestroyed(), true);
    await window.loadURL('about:blank');
    await verifyTabLifecycle(window);
    await verifyFreshRunCancellation(window, url);
    await verifyDataHubProxy(window);
    console.log(
      'PASS: Run button from paused browser and preview, visible page, screenshots, refs, navigation, extraction, foreach, recording, pause, abort, manual takeover, retention, isolation, IPC guard, and Electron SQLite'
    );
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    browser.dispose();
    server.close();
    app.exit(
      typeof process.exitCode === 'number' ? process.exitCode : Number(process.exitCode) || 0
    );
  }
}
void main();
