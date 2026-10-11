import assert from 'node:assert/strict';
import type { BrowserWindow, WebContentsView } from 'electron';
import type { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';

/** Exercise the production renderer's dialog observer through to the native view. */
export async function verifyBrowserOverlayVisibility(
  window: BrowserWindow,
  view: WebContentsView,
  browser: DataHubBrowserService,
): Promise<void> {
  const waitForVisibility = async (visible: boolean) => {
    const deadline = Date.now() + 3000;
    while (view.getVisible() !== visible && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(view.getVisible(), visible, `Native page should be ${visible ? 'shown' : 'hidden'}`);
  };
  const removeOverlay = () => window.webContents.executeJavaScript(
    `document.querySelector('#test-browser-overlay')?.remove()`,
  );
  const before = browser.state('chat-a');
  const bounds = view.getBounds();
  for (const attributes of [
    { role: 'dialog', 'data-state': 'open' },
    { role: 'dialog', 'aria-modal': 'true' },
    { role: 'alertdialog' },
    { 'data-covers-app': '' },
  ]) {
    await window.webContents.executeJavaScript(`{
      const overlay = document.createElement('div');
      overlay.id = 'test-browser-overlay';
      for (const [key, value] of Object.entries(${JSON.stringify(attributes)}))
        overlay.setAttribute(key, value);
      document.body.append(overlay);
    }`);
    await waitForVisibility(false);
    // Bounds refreshes must not raise the page through an open dialog.
    browser.setBounds('chat-a', bounds);
    assert.equal(view.getVisible(), false);
    assert.equal(browser.state('chat-a').paused, before.paused);
    assert.equal(browser.state('chat-a').url, before.url);
    await removeOverlay();
    await waitForVisibility(true);
  }
  // A docked Changes pane is a region, so the adjacent browser stays visible.
  await window.webContents.executeJavaScript(`{
    const pane = document.createElement('section');
    pane.id = 'test-browser-overlay';
    pane.setAttribute('data-docked', 'true');
    pane.setAttribute('aria-label', 'Changes');
    document.body.append(pane);
  }`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(view.getVisible(), true);
  await removeOverlay();
  console.log('PASS: app overlays hide the native browser and closing them restores it');
}
