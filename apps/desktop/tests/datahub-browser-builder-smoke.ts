import assert from 'node:assert/strict';
import type { BrowserWindow, WebContentsView } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDatasetStore } from '@flexcrew/core/services/datahub/datasetStore.js';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';

let emptySource = false;
/** Return a controllably changed source to test fresh validation after a successful preview. */
export function currentBuilderFixture(): string {
  return emptySource
    ? '<!doctype html><title>Empty builder source</title><p>Records removed</p>'
    : builderFixture;
}

export const builderFixture = `<!doctype html><title>Builder fixture</title>
<style>body{margin:12px;font:16px sans-serif}article{padding:8px;margin:4px;border:1px solid #888}h2{font-size:18px;margin:4px}a{display:block;padding:4px}</style>
<div id="companies"><article class="company"><h2>Alpha</h2><a class="website" href="/alpha">Alpha website</a></article><article class="company"><h2>Beta</h2></article><article class="company"><h2>Gamma</h2><a class="website" href="/gamma">Gamma website</a></article></div>
<input id="password" type="password" value="secret"><button id="danger">Do not activate</button>
<script>window.clicks=0;addEventListener('click',()=>window.clicks++,true);</script>`;

/** Bound every asynchronous UI/native interaction so a missing event fails with useful context. */
async function until(test: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const end = Date.now() + 6000;
  while (!(await test())) {
    if (Date.now() > end) throw new Error('Timed out waiting for builder ' + label);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
/** Exercise real native picking and the production renderer/preload/IPC save path. */
export async function verifyTemplateBuilder(
  window: BrowserWindow,
  view: WebContentsView,
  browser: DataHubBrowserService,
  url: string,
  dir: string
): Promise<void> {
  const catalog = getDatasetStore();
  const before = catalog.listTemplates().length;
  const datasets = catalog.listDatasets().length;
  await browser.open('chat-a', url + '/builder');
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="Build template by selecting elements"]').click()`
  );
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes(
        'Pick a field'
      ),
    'editor'
  );
  /** Operate controls in the application document, never by injecting page-side picker calls. */
  const click = async (text: string) => {
    await until(
      async () =>
        await window.webContents.executeJavaScript(
          `[...document.querySelectorAll('button')].some(button=>button.textContent.trim()===${JSON.stringify(text)} && !button.disabled)`
        ),
      'enabled ' + text
    );
    return window.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(text)}).click()`
    );
  };
  /** Set a React controlled input using its native setter and real input event. */
  const fill = (label: string, value: string) =>
    window.webContents
      .executeJavaScript(
        `(()=>{const input=document.querySelector('[aria-label="${label}"]');if(!(input instanceof HTMLInputElement)) throw new Error('Expected input, got '+(input?.outerHTML ?? 'missing'));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`
      )
      .catch((error) => {
        throw new Error('Fill ' + label + ': ' + error.message);
      });
  /** Send trusted native page input so selection suppression is tested before page listeners. */
  const pick = async (selector: string) => {
    await click('Fields');
    await click('Pick a field');
    await until(() => !!browser.state('chat-a').builder?.picking, 'selection mode');
    const point = await view.webContents.executeJavaScript(
      `(()=>{const element=document.querySelector(${JSON.stringify(selector)});element.scrollIntoView({block:'center'});const r=element.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`
    );
    const zoom = view.webContents.getZoomFactor();
    const native = { x: Math.round(point.x * zoom), y: Math.round(point.y * zoom) };
    view.webContents.sendInputEvent({ type: 'mouseMove', ...native });
    view.webContents.sendInputEvent({
      type: 'mouseDown',
      ...native,
      button: 'left',
      clickCount: 1,
    });
    view.webContents.sendInputEvent({ type: 'mouseUp', ...native, button: 'left', clickCount: 1 });
    await until(
      () =>
        !!browser.state('chat-a').builder?.selection || !!browser.state('chat-a').builder?.error,
      'selected element'
    );
    const selected = browser.state('chat-a').builder?.selection;
    if (selected)
      await until(
        async () =>
          (await window.webContents.executeJavaScript('document.body.innerText')).includes(
            'Selected ' + selected.tag + ': ' + selected.text
          ),
        'selected label form'
      );
  };
  await pick('#password');
  assert.match(browser.state('chat-a').builder?.error ?? '', /input|editable/i);
  assert.equal(browser.state('chat-a').builder?.selection, undefined);
  assert(!JSON.stringify(browser.state('chat-a').builder).includes('secret'));
  await click('Cancel selection');
  await until(() => !browser.state('chat-a').builder?.picking, 'cancel');
  await pick('article:first-child h2');
  assert.equal(browser.state('chat-a').builder?.selection?.text, 'Alpha');
  await until(
    async () =>
      !!(await window.webContents.executeJavaScript(
        `document.querySelector('[aria-label="Selected field label"]')!==null`
      )),
    'label input'
  );
  await fill('Selected field label', 'Company name');
  await click('Add field');
  await until(() => browser.state('chat-a').builder?.fields.length === 1, 'first field');
  await pick('article:last-child a');
  assert.equal(
    await view.webContents.executeJavaScript('window.clicks'),
    0,
    'Selection must not activate even capture-phase page listeners'
  );
  assert(view.webContents.getURL().endsWith('/builder'), 'Selecting links must not navigate');
  await fill('Selected field label', 'Website');
  await click('Add field');
  await until(() => browser.state('chat-a').builder?.fields.length === 2, 'second field');
  await click('Preview & save');
  await fill('Builder template name', 'Picked companies');
  await click('Preview rows');
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes(
        'Preview: 3 rows'
      ),
    'actual preview'
  );
  const rows = browser.state('chat-a').preview;
  assert.deepEqual(rows, [
    { 'Company name': 'Alpha', Website: '/alpha' },
    { 'Company name': 'Beta', Website: null },
    { 'Company name': 'Gamma', Website: '/gamma' },
  ]);
  assert.equal(catalog.listTemplates().length, before, 'Preview does not save templates');
  assert.equal(catalog.listDatasets().length, datasets, 'Preview does not persist datasets');
  await click('Fields');
  const recordedBeforeDetails = JSON.stringify(browser.state('chat-a').recordedTemplates);
  await click('Open link & add fields');
  await until(
    () => view.webContents.getURL().endsWith('/gamma') && !!browser.state('chat-a').builder?.detail,
    'sample detail page'
  );
  await pick('#description');
  await fill('Selected field label', 'Description');
  await click('Add field');
  await until(() => browser.state('chat-a').builder?.fields.length === 3, 'detail field');
  await click('Return to source');
  await until(
    () =>
      view.webContents.getURL().endsWith('/builder') && !browser.state('chat-a').builder?.detail,
    'return to source'
  );
  assert.equal(
    JSON.stringify(browser.state('chat-a').recordedTemplates),
    recordedBeforeDetails,
    'Editor sample navigation must not pollute recorded source setup'
  );
  await click('Preview & save');
  await click('Preview rows');
  await until(
    () =>
      browser
        .state('chat-a')
        .preview.some((row) => row.Description === 'Gamma builds useful software.'),
    'linked extraction'
  );
  assert.deepEqual(browser.state('chat-a').preview, [
    { 'Company name': 'Alpha', Website: '/alpha', Description: 'Alpha builds useful software.' },
    { 'Company name': 'Beta', Website: null, Description: null },
    { 'Company name': 'Gamma', Website: '/gamma', Description: 'Gamma builds useful software.' },
  ]);
  assert(
    view.webContents.getURL().endsWith('/builder'),
    'Linked execution restores the source browser'
  );
  assert.equal(catalog.listTemplates().length, before, 'Linked preview must not save');
  window.show();
  window.focus();
  await window.webContents.executeJavaScript(
    'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  writeFileSync(join(dir, 'builder-ui.png'), (await window.capturePage()).toPNG());
  // Release desktop focus after visual QA while validating the remaining actions through IPC.
  window.blur();
  await click('Validate & save template');
  await until(() => catalog.listTemplates().length === before + 1, 'verified save');
  const saved = catalog.listTemplates().find((template) => template.name === 'Picked companies')!;
  const result = await window.webContents.executeJavaScript(
    `window.agentApi.runDataHubTemplate('chat-a',${JSON.stringify(saved.id)})`
  );
  assert.equal(result.rowCount, 3, 'Saved template replays source URL on same Electron browser');
  // A source change must fail fresh save validation rather than persist a now-empty template.
  emptySource = true;
  await assert.rejects(
    window.webContents.executeJavaScript(
      `window.agentApi.saveDataHubBuilder('chat-a',{name:'Do not save empty',scope:'repeated',includeRecorded:false})`
    ),
    /0 rows|no usable|empty|no records/i
  );
  assert.equal(catalog.listTemplates().length, before + 1);
  emptySource = false;
  await browser.open('chat-a', url + '/builder');
  await pick('article:first-child h2');
  const staleId = browser.state('chat-a').builder!.selection!.id;
  await view.webContents.executeJavaScript(`document.querySelector('h2').remove()`);
  await assert.rejects(
    browser.builderAction('chat-a', { action: 'add', selectionId: staleId, name: 'Stale' }),
    /changed|disappeared/
  );
  await browser.builderAction('chat-a', { action: 'stop' });
  await click('Fields');
  await click('Pick a field');
  await until(() => !!browser.state('chat-a').builder?.picking, 'restart picker');
  view.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  view.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await until(() => !browser.state('chat-a').builder?.picking, 'Escape');
  await click('Fields');
  await click('Pick a field');
  await until(() => !!browser.state('chat-a').builder?.picking, 'hidden picker setup');
  browser.hide();
  await until(() => !browser.state('chat-a').builder?.picking, 'hidden mode reset');
  // Restoring the viewport preserves labelled fields, without reactivating selection mode.
  browser.setBounds('chat-a', { x: 500, y: 100, width: 550, height: 600 });
  assert.equal(browser.state('chat-a').builder?.fields.length, 3);
  await assert.rejects(
    window.webContents.executeJavaScript(
      `window.agentApi.dataHubBuilderAction('wrong-chat',{action:'clear'})`
    ),
    /not active/
  );
  await click('Close builder');
  catalog.deleteTemplate(saved.id);
  if (result.datasetId) catalog.deleteDataset(result.datasetId);
  console.log(
    'PASS: native point-and-click selection, input exclusion, sparse row preview, linked-page joins, explicit verified save, replay, Escape, hidden-mode reset, and stale-chat protection'
  );
  console.log('Builder screenshot: ' + join(dir, 'builder-ui.png'));
}
