import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import type { BrowserWindow, WebContentsView } from 'electron';
import { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { dataHubErrorMessage } from '../src/renderer/src/lib/datahubErrors.js';

/** Wait for actual renderer/IPC state with a bounded deadline. */
async function until(test: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const end = Date.now() + 6000;
  while (!(await test())) {
    if (Date.now() > end) throw new Error('Timed out waiting for ' + label);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/** Verify native page retention, active ownership, URL paths, and actual tab-strip controls through preload IPC. */
export async function verifyBrowserTabs(
  window: BrowserWindow,
  original: WebContentsView,
  browser: DataHubBrowserService,
  url: string,
  dir: string
): Promise<void> {
  const first = browser.state('chat-a');
  const originalId = first.activeTabId!;
  const originalDraft = JSON.stringify(first.builder?.fields);
  await window.webContents.executeJavaScript(
    `document.querySelector('[title="New browser tab"]').click()`
  );
  await until(() => browser.state('chat-a').tabs?.length === 2, 'second tab');
  const secondId = browser.state('chat-a').activeTabId!;
  const second = window.contentView.children[0] as WebContentsView;
  const secondContents = second.webContents;
  assert.notEqual(second, original);
  assert.equal(original.webContents.isDestroyed(), false);
  assert.equal(
    second.webContents.session,
    original.webContents.session,
    'Tabs share the chat login partition'
  );
  assert.equal(await second.webContents.executeJavaScript('typeof window.agentApi'), 'undefined');
  assert.equal(browser.state('chat-a').builder, undefined, 'New tabs have independent drafts');
  /** Navigate using the production address form, including React controlled input events. */
  const navigate = async (value: string) => {
    await window.webContents.executeJavaScript(
      `(()=>{const input=document.querySelector('[aria-label="Browser URL"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    await window.webContents.executeJavaScript(
      `document.querySelector('[aria-label="Browser URL"]').form.requestSubmit()`
    );
  };
  await navigate('/second');
  await until(
    async () =>
      (await window.webContents.executeJavaScript('document.body.innerText')).includes(
        'Open a website URL'
      ),
    'blank-tab path feedback'
  );
  await navigate(url + '/second');
  await until(() => second.webContents.getURL().endsWith('/second'), 'new tab navigation');
  await second.webContents.executeJavaScript(
    `document.querySelector('h1').textContent='Retained second page'`
  );
  /** Select an actual rendered tab rather than replacing the main browser pointer in the test. */
  const select = async (id: string) => {
    await until(
      async () =>
        await window.webContents.executeJavaScript(
          `!!document.querySelector('[data-tab-id="${id}"]')`
        ),
      'rendered tab'
    );
    await window.webContents.executeJavaScript(
      `document.querySelector('[data-tab-id="${id}"]').click()`
    );
    await until(() => browser.state('chat-a').activeTabId === id, 'selected tab');
  };
  await select(originalId);
  assert.equal(window.contentView.children[0], original);
  assert.equal(JSON.stringify(browser.state('chat-a').builder?.fields), originalDraft);
  await select(secondId);
  assert.equal(
    await second.webContents.executeJavaScript('document.querySelector("h1").textContent'),
    'Retained second page'
  );
  await navigate('/delayed');
  await until(
    () => second.webContents.getTitle() === 'Delayed document',
    'relative address navigation'
  );
  const third = await window.webContents.executeJavaScript(
    `window.agentApi.dataHubBrowserTab('chat-a',{action:'new',url:'/second'})`
  );
  assert(third.url.endsWith('/second'));
  await new Promise((resolve) => setTimeout(resolve, 150));
  writeFileSync(join(dir, 'browser-tabs-ui.png'), (await window.capturePage()).toPNG());
  await window.webContents.executeJavaScript(
    `(()=>{const tab=document.querySelector('[data-tab-id="${secondId}"]');tab.parentElement.querySelector('[title="Close tab"]').click();})()`
  );
  await until(() => browser.state('chat-a').tabs?.length === 2, 'close background tab');
  assert.equal(secondContents.isDestroyed(), true);
  assert.equal(browser.state('chat-a').activeTabId, third.activeTabId);
  await select(originalId);
  await window.webContents.executeJavaScript(
    `window.agentApi.dataHubBrowserTab('chat-a',{action:'close',tabId:${JSON.stringify(third.activeTabId)}})`
  );
  await browser.control('chat-a', 'resume');
  const waiting = browser.command('chat-a', { action: 'wait', milliseconds: 400 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  await assert.rejects(browser.tabAction('chat-a', { action: 'new' }), /Finish or cancel/);
  await waiting;
  await assert.rejects(
    window.webContents.executeJavaScript(
      `window.agentApi.dataHubBrowserTab('stale-chat',{action:'new'})`
    ),
    /not active/
  );
  // A bounded number of live views protects memory; closing them keeps the original page intact.
  for (let i = 0; i < 5; i++) await browser.tabAction('chat-a', { action: 'new' });
  await assert.rejects(browser.tabAction('chat-a', { action: 'new' }), /6 tabs/);
  await browser.tabAction('chat-a', { action: 'select', tabId: originalId });
  for (const tab of browser.state('chat-a').tabs!)
    if (tab.id !== originalId)
      await browser.tabAction('chat-a', { action: 'close', tabId: tab.id });
  assert.equal(window.contentView.children[0], original);
  assert.equal(browser.state('chat-a').tabs?.length, 1);
  assert.match(
    dataHubErrorMessage(
      new Error(
        `Error invoking remote method 'datahub:builder-action': [{"code":"invalid_value","path":["action"]}]`
      )
    ),
    /Restart/
  );
  console.log(
    'PASS: native tabs, blank-page path feedback, relative address navigation, per-tab drafts, page retention, active-run guard, bounds, stale-chat protection, tab limit, and old-backend feedback'
  );
}

/** Verify last-tab closure and chat partitions after the renderer's active-chat viewport loop is unmounted. */
export async function verifyTabLifecycle(window: BrowserWindow): Promise<void> {
  const browser = new DataHubBrowserService();
  browser.attachWindow(window);
  try {
    browser.setBounds('tabs-one', { x: 400, y: 100, width: 500, height: 500 });
    const first = await browser.tabAction('tabs-one', { action: 'new' });
    const firstContents = (window.contentView.children[0] as WebContentsView).webContents;
    const firstSession = firstContents.session;
    await browser.tabAction('tabs-one', { action: 'close', tabId: first.activeTabId! });
    assert.equal(browser.state('tabs-one').open, false);
    assert.equal(browser.state('tabs-one').tabs?.length, 0);
    await until(() => firstContents.isDestroyed(), 'last-tab disposal');
    const reopened = await browser.tabAction('tabs-one', { action: 'new' });
    assert.equal(reopened.open, true);
    assert.notEqual(reopened.activeTabId, first.activeTabId);
    assert.equal(
      (window.contentView.children[0] as WebContentsView).webContents.session,
      firstSession
    );
    browser.setBounds('tabs-two', { x: 400, y: 100, width: 500, height: 500 });
    await browser.tabAction('tabs-two', { action: 'new' });
    assert.notEqual(
      (window.contentView.children[0] as WebContentsView).webContents.session,
      firstSession
    );
    browser.close('tabs-two');
    browser.close('tabs-one');
    console.log(
      'PASS: last native tab disposal, blank reopening, same-chat cookies, and isolated chat partitions'
    );
  } finally {
    browser.dispose();
  }
}
