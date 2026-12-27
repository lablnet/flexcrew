/**
 * Runs the in-app browser in real Electron with explicit control and checks what unit tests cannot:
 * the layer above the page follows it everywhere, keeps the user's input away while the agent's own
 * input still lands, never shows up in the agent's screenshots, and goes away when the user takes
 * control, signs in, or the turn ends.
 */
import { app, BrowserWindow, nativeImage, type WebContentsView } from 'electron';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DataHubScreenshot } from '@flexcrew/core/types/datahubBrowser.js';
import { BackgroundParking } from '../src/main/browser/backgroundParking.js';
import { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';
import { BackgroundBrowserHost } from '../src/main/browser/backgroundBrowserHost.js';
import { browserProfileManager } from '../src/main/browser/browserProfileManager.js';
import { chromeBridgeServer } from '../src/main/browser/chromeBridgeServer.js';
import { createAgentBrowserBridge } from '../src/main/browser/datahubAgentBridge.js';
import { getBrowserAccessPolicy } from '@flexcrew/core/services/browser/background/bridge.js';
import { parseBrowserUrl } from '@flexcrew/core/services/browser/background/urlGuard.js';

app.setPath('userData', join(mkdtempSync(join(tmpdir(), 'browser-control-smoke-')), 'user-data'));

const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  if (req.url === '/login') {
    res.end('<!doctype html><title>Login</title><h1>Sign in</h1><form><input type="email" name="email"><input type="password" name="password"><button>Sign in</button></form>');
    return;
  }
  res.end(`<!doctype html><title>Start</title><body style="margin:0;background:#fff;height:2400px">
    <button id="go" style="position:absolute;left:100px;top:100px;width:120px;height:40px">Go</button>
    <input id="name" style="position:absolute;left:100px;top:180px;width:200px">
    <p id="count" style="position:absolute;left:100px;top:240px">0</p>
    <script>let n = 0; document.getElementById('go').addEventListener('click', () => { document.getElementById('count').textContent = ++n; });</script></body>`);
});

const CHAT = 'chat';
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (test: () => unknown, label: string) => {
  const end = Date.now() + 5000;
  while (!(await test())) {
    if (Date.now() > end) throw new Error('Timed out waiting for ' + label);
    await pause(25);
  }
};

async function main(): Promise<void> {
  await app.whenReady();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const window = new BrowserWindow({ width: 1100, height: 800, show: false });
  await window.loadURL('data:text/html,<input id=composer>');
  window.showInactive();
  const browser = new DataHubBrowserService({ parking: new BackgroundParking(), agentControl: true });
  browser.attachWindow(window);
  const controllers: string[] = [];
  browser.subscribe((state) => { if (controllers.at(-1) !== state.controller) controllers.push(state.controller!); });
  // The IPC route the layer's button uses in the app.
  const { ipcMain } = await import('electron');
  ipcMain.handle('agent-overlay:take-control', (event) => browser.takeControlFromOverlay(event.sender.id));

  const bounds = { x: 200, y: 80, width: 800, height: 600 };
  const children = () => window.contentView.children as WebContentsView[];
  const isOverlay = (view?: WebContentsView) => !!view?.webContents?.getURL().startsWith('data:text/html;charset=utf-8,') && view.webContents.getURL().includes('takeControl');
  const pageView = () => children().find((view) => view.webContents?.getURL().startsWith('http'))!;
  const inPage = (code: string) => pageView().webContents.executeJavaScript(code);
  const count = async () => Number(await inPage('document.getElementById("count").textContent'));
  const command = (input: Record<string, unknown>, signal?: AbortSignal) => browser.command(CHAT, input as never, signal);
  const userClick = (view: WebContentsView, x: number, y: number) => {
    for (const type of ['mouseDown', 'mouseUp'] as const) view.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
  };

  // Nobody has control until the agent acts; the user's own browsing is never "paused".
  browser.setBounds(CHAT, bounds);
  await browser.open(CHAT, url);
  assert.deepEqual([browser.state(CHAT).controller, browser.state(CHAT).paused], ['none', false]);
  userClick(pageView(), 150, 120);
  await until(async () => (await count()) === 1, 'the user\'s click while nobody has control');
  assert.equal(browser.state(CHAT).paused, false, 'the user\'s click changes nothing about control');
  assert.equal(children().some(isOverlay), false);

  // The first action takes control, and it stays taken between actions.
  browser.beginTurn(CHAT);
  await command({ action: 'snapshot' });
  await until(() => isOverlay(children().at(-1)), 'the layer above the page');
  const overlay = children().at(-1)!;
  assert.equal(browser.state(CHAT).controller, 'agent');
  assert.deepEqual(overlay.getBounds(), pageView().getBounds(), 'the layer covers exactly the page');
  const cursor = () => overlay.webContents.executeJavaScript(
    '({ transform: document.getElementById("cursor").style.transform, label: document.getElementById("label").textContent, on: document.getElementById("cursor").classList.contains("on") })'
  );

  // The agent's click lands under the layer, with the cursor on the button.
  await command({ action: 'click', selector: '#go' });
  assert.equal(await count(), 2);
  assert.deepEqual(await cursor(), { transform: 'translate(158px, 118px)', label: 'Clicking', on: true });

  // Coordinate and keyboard input work too, without taking focus from the chat.
  const shot = (await command({ action: 'screenshot' })) as DataHubScreenshot;
  await command({ action: 'mouse_click', screenshot_id: shot.screenshot_id, x: (150 * shot.width) / shot.viewportWidth, y: (190 * shot.height) / shot.viewportHeight });
  await command({ action: 'type_text', value: 'Ada' });
  assert.equal(await inPage('document.getElementById("name").value'), 'Ada');
  assert.equal(pageView().webContents.isFocused(), false, 'the page did not take focus');
  assert.equal(BrowserWindow.getFocusedWindow(), null, 'the app did not take focus');
  assert.equal((await cursor()).label, 'Typing');

  // The agent never sees its own cursor.
  const clean = (await command({ action: 'screenshot' })) as DataHubScreenshot;
  const bitmap = nativeImage.createFromDataURL(clean.dataUrl).toBitmap();
  let accent = 0;
  for (let i = 0; i < bitmap.length; i += 4) if (Math.abs(bitmap[i] - 229) < 12 && Math.abs(bitmap[i + 1] - 70) < 12 && Math.abs(bitmap[i + 2] - 79) < 12) accent++;
  assert.equal(accent, 0, 'the cursor is not in the screenshot');

  // Even input that reaches the page itself is refused while the agent has control.
  userClick(pageView(), 150, 120);
  pageView().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'x' });
  await pause(400);
  assert.equal(await count(), 2);
  assert.deepEqual([browser.state(CHAT).controller, browser.state(CHAT).paused], ['agent', false], 'a stray click never changes control');
  await assert.rejects(browser.open(CHAT, url), /Take control/);
  await assert.rejects(browser.control(CHAT, 'reload'), /Take control/);

  // The layer follows the page: menus over it, zoom, resize, and a window of its own.
  browser.setOccluded(CHAT, true);
  assert.equal(children().some(isOverlay), false, 'hidden with the page under a menu');
  browser.setOccluded(CHAT, false);
  assert.equal(children().at(-1), overlay);
  pageView().webContents.setZoomFactor(1.25);
  await command({ action: 'click', selector: '#go' });
  assert.equal((await cursor()).transform, 'translate(198px, 148px)', 'the cursor follows page zoom');
  pageView().webContents.setZoomFactor(1);
  browser.setBounds(CHAT, { ...bounds, width: 700 });
  assert.equal(overlay.getBounds().width, 700);
  browser.popout(CHAT);
  const popped = BrowserWindow.getAllWindows().find((other) => other.getTitle().includes('Popout'))!;
  assert.equal(popped.contentView.children.at(-1), overlay, 'the layer moved to the page\'s window');
  browser.dock(CHAT);
  assert.equal(children().at(-1), overlay, 'and back');
  browser.setBounds(CHAT, null);
  assert.equal(children().length, 0, 'nothing is left when the pane closes');
  await browser.backgroundCommand(CHAT, { action: 'snapshot' });
  browser.setBounds(CHAT, bounds);
  assert.equal(children().at(-1), overlay);

  // Pressing the page explains why nothing happens and offers control.
  const before = await count();
  userClick(overlay, 400, 300);
  await until(() => overlay.webContents.executeJavaScript('document.getElementById("prompt").classList.contains("on")'), 'the Take control prompt');
  const box = await overlay.webContents.executeJavaScript('(() => { const r = document.getElementById("take").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()');
  userClick(overlay, Math.round(box.x), Math.round(box.y));
  await until(() => browser.state(CHAT).controller === 'user', 'control for the user');
  assert.equal(children().some(isOverlay), false, 'the user can reach the page');

  // The agent's next action waits; the user works; the action is not run on the changed page.
  let settled = false;
  const waiting = command({ action: 'click', selector: '#go' }).finally(() => { settled = true; }) as Promise<Record<string, unknown>>;
  userClick(pageView(), 150, 120);
  await until(async () => (await count()) === before + 1, 'the user\'s click after taking control');
  await browser.control(CHAT, 'reload');
  await until(() => !browser.state(CHAT).loading, 'the user\'s reload');
  await pause(300);
  assert.equal(settled, false, 'the agent waits');
  await browser.control(CHAT, 'resume');
  const result = await waiting;
  assert.equal(result.control, 'returned');
  assert.ok(result.snapshot_id && Array.isArray(result.nodes), 'with a fresh look at the page');
  assert.equal(await count(), 0, 'the old click was not repeated');
  assert.equal(browser.state(CHAT).controller, 'agent');
  await command({ action: 'click', selector: '#go' });
  assert.equal(await count(), 1, 'the agent carries on');

  // Looking at the console first shows nothing of the page, so the click after it is still held back.
  await browser.control(CHAT, 'take-control');
  await browser.control(CHAT, 'resume');
  await command({ action: 'console_logs' });
  assert.equal(((await command({ action: 'click', selector: '#go' })) as { control?: string }).control, 'returned');
  assert.equal(await count(), 1, 'not clicked');

  // Taking control mid-drag: the drag finishes and releases the button before the user gets the page.
  const dragShot = (await command({ action: 'screenshot' })) as DataHubScreenshot;
  const drag = command({ action: 'mouse_drag', screenshot_id: dragShot.screenshot_id, x: 300, y: 300, end_x: 420, end_y: 340, milliseconds: 900 });
  await pause(500);
  await browser.control(CHAT, 'take-control');
  assert.equal(children().at(-1), overlay, 'still shielded during the drag');
  await drag;
  assert.equal(children().some(isOverlay), false);

  // Stop while the agent waits: the request ends and the next message can use the page at once.
  const abort = new AbortController();
  const stopped = assert.rejects(command({ action: 'snapshot' }, abort.signal), /stopped/);
  await pause(50);
  abort.abort();
  browser.interrupt(CHAT);
  await stopped;
  assert.deepEqual([browser.state(CHAT).controller, browser.state(CHAT).paused, browser.state(CHAT).error], ['none', false, undefined]);
  browser.beginTurn(CHAT);
  await command({ action: 'click', selector: '#go' });
  // Stop during a running action behaves the same.
  const running = new AbortController();
  const runningStop = assert.rejects(command({ action: 'wait', milliseconds: 5000 }, running.signal), /cancelled|interrupted|stopped/);
  await pause(300);
  running.abort();
  await runningStop;
  assert.deepEqual([browser.state(CHAT).controller, browser.state(CHAT).paused], ['none', false]);

  // A tab the user opens while they have control is the page the agent continues on.
  browser.beginTurn(CHAT);
  await command({ action: 'snapshot' });
  await assert.rejects(browser.tabAction(CHAT, { action: 'new' }), /Take control/);
  await browser.control(CHAT, 'take-control');
  const onNewTab = command({ action: 'snapshot' }) as Promise<{ url: string }>;
  await browser.tabAction(CHAT, { action: 'new', url: `${url}?second` });
  await browser.control(CHAT, 'resume');
  assert.match((await onNewTab).url, /second/);
  assert.equal(children().at(-1), overlay, 'the layer is above the new tab');

  // A sign-in needs the user on the page, so the layer steps aside without a takeover.
  const signIn = command({ action: 'navigate', url: `${url}login` });
  const signInStopped = assert.rejects(signIn);
  await until(() => browser.state(CHAT).handoff, 'the sign-in request');
  assert.equal(children().some(isOverlay), false, 'the user can sign in');
  browser.interrupt(CHAT);
  await signInStopped;
  assert.deepEqual([browser.state(CHAT).handoff, browser.state(CHAT).paused], [undefined, false]);

  // Work outside a turn (a template the user runs) releases control by itself; so does the turn's end.
  await command({ action: 'navigate', url });
  assert.equal(browser.state(CHAT).controller, 'none');
  // Taking control of it stops it, and then nobody holds the page: no agent is waiting.
  const template = assert.rejects(browser.execute(CHAT, [{ tab: 'main', initSteps: [{ id: 'open', action: 'navigate', value: url }, { id: 'wait', action: 'wait', wait: 5000 }], perPageSteps: [] }] as never));
  await until(() => browser.state(CHAT).execution?.status === 'running' && browser.state(CHAT).controller === 'agent', 'the template run');
  await browser.control(CHAT, 'take-control');
  await template;
  assert.equal(browser.state(CHAT).controller, 'none');
  browser.beginTurn(CHAT);
  await command({ action: 'snapshot' });
  browser.endTurn(CHAT);
  assert.equal(browser.state(CHAT).controller, 'none');
  assert.equal(children().some(isOverlay), false);
  browser.close(CHAT);
  await until(() => !overlay.webContents || overlay.webContents.isDestroyed(), 'the layer to go with the page');

  // With Connected Chrome chosen the agent works there although the pane is closed, and nowhere else when it is not connected.
  browser.hide();
  browserProfileManager.store.setBackendMode('chrome-extension');
  const agent = createAgentBrowserBridge(browser);
  const host = new BackgroundBrowserHost(browser, () => {}, () => {});
  assert.equal(host.state(CHAT).engine, 'chrome');
  await assert.rejects(agent.command(CHAT, { action: 'navigate', url: 'http://8.8.8.8/' }), /not connected/);
  const sent: string[] = [];
  let tabUrl = 'http://8.8.8.8/';
  chromeBridgeServer.request = async (action) => {
    sent.push(action);
    return action === 'agent_tab' || action === 'navigate' ? { tabId: 1, url: tabUrl } : { ok: true };
  };
  for (const run of [agent.command, host.command.bind(host)] as (typeof agent.command)[]) {
    assert.match(JSON.stringify(await run(CHAT, { action: 'navigate', url: 'http://8.8.8.8/' })), /user's own Chrome/);
    // A local address needs the user's approval for Chrome, also when a public page led there.
    await assert.rejects(run(CHAT, { action: 'navigate', url }), /not approved/);
    tabUrl = url;
    await assert.rejects(run(CHAT, { action: 'click', selector: '#go' }), /not approved/);
    tabUrl = 'http://8.8.8.8/';
  }
  assert.deepEqual(sent, ['navigate', 'agent_tab', 'navigate', 'agent_tab']);
  getBrowserAccessPolicy().recordApproval(CHAT, parseBrowserUrl(url), 'chrome');
  tabUrl = url;
  await agent.command(CHAT, { action: 'navigate', url });
  assert.equal(browser.state(CHAT).open, false, 'no page was opened in the built-in browser');
  window.destroy();
}

main().then(
  () => { console.log('browser control smoke test passed'); server.close(); app.exit(0); },
  (error) => { console.error(error); server.close(); app.exit(1); }
);
