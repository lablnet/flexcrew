/**
 * Runs the in-app browser inside real Electron against a local page and checks what unit tests
 * cannot: that the agent can use a chat's page with the pane closed without anything appearing or
 * taking focus, that screenshots are real and fresh, that opening the pane shows the very same
 * page (and closing it lets work continue), and that an out-of-view page cannot reach unapproved
 * local addresses.
 */
import { app, BrowserWindow, nativeImage } from 'electron';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { BackgroundBrowserState } from '@flexcrew/core/types/backgroundBrowser.js';
import type { DataHubScreenshot } from '@flexcrew/core/types/datahubBrowser.js';
import { getBrowserAccessPolicy } from '@flexcrew/core/services/browser/background/bridge.js';
import { parseBrowserUrl } from '@flexcrew/core/services/browser/background/urlGuard.js';
import { BackgroundBrowserHost } from '../src/main/browser/backgroundBrowserHost.js';
import { BackgroundParking } from '../src/main/browser/backgroundParking.js';
import { DataHubBrowserService } from '../src/main/browser/datahubBrowser.js';

app.setPath('userData', join(mkdtempSync(join(tmpdir(), 'background-browser-smoke-')), 'user-data'));

let secretHits = 0;
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  if (req.url === '/secret') {
    secretHits += 1;
    res.end('SECRET');
  } else if (req.url === '/heading') {
    // The shape of example.com: one heading, a paragraph and a link.
    res.end('<!doctype html><title>Example Domain</title><body><div><h1>Example Domain</h1><p>This domain is for use in examples.</p><a href="/">More information</a></div></body>');
  } else if (req.url?.startsWith('/probe')) {
    // A page that tries to reach a local host the user never approved.
    const port = (server.address() as AddressInfo).port;
    res.end(`<!doctype html><title>Probe</title><body><p id="r">pending</p><script>
      fetch('http://localhost:${port}/secret').then(r => r.text()).then(t => { document.getElementById('r').textContent = 'LEAK ' + t; })
        .catch(() => { document.getElementById('r').textContent = 'blocked'; });
      const i = new Image(); i.src = 'http://localhost:${port}/secret';
    </script></body>`);
  } else {
    res.end(`<!doctype html><title>Start</title><body style="margin:0;background:rgb(0,170,0)">
      <label>Name <input id="name"></label><button id="go">Go</button><p id="out"></p>
      <script>document.getElementById('go').addEventListener('click', () => {
        document.getElementById('out').textContent = 'Hello, ' + document.getElementById('name').value;
        document.title = 'Greeted'; document.body.style.background = 'rgb(0,0,170)';
      });</script></body>`);
  }
});

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const visibleWindows = () => BrowserWindow.getAllWindows().filter((window) => window.isVisible());
/** A window counts as seen by the user only when it is on screen and not practically transparent. */
const seenWindows = () => visibleWindows().filter((window) => window.getOpacity() > 0.05);

async function main(): Promise<void> {
  await app.whenReady();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Stand-in for the application window that hosts the browser pane; kept hidden for the test.
  const appWindow = new BrowserWindow({ width: 1200, height: 800, show: false });
  const browser = new DataHubBrowserService({ parking: new BackgroundParking() });
  browser.attachWindow(appWindow);
  const states: BackgroundBrowserState[] = [];
  const paneRequests: string[] = [];
  const host = new BackgroundBrowserHost(browser, (state) => states.push(state), (name) => paneRequests.push(name));
  // The agent tool records this after the user approves; here the test stands in for the user.
  getBrowserAccessPolicy().recordApproval('chat', parseBrowserUrl(`${origin}/`));

  // The pane has never been opened: the agent still opens and uses the page, out of view.
  const opened = JSON.stringify(await host.command('chat', { action: 'navigate', url: `${origin}/` }));
  assert.match(opened, /Go/, 'the snapshot describes the page');
  assert.equal(visibleWindows().length, 0, 'no window is on screen after a command');
  assert.equal(BrowserWindow.getFocusedWindow(), null, 'no window took focus');
  assert.deepEqual([host.state('chat').open, host.state('chat').inView], [true, false]);
  assert.equal(appWindow.contentView.children.length, 0, 'the page is not in the app window yet');

  // While a command runs the page may be exposed, but never visibly and never focusable.
  const during = host.command('chat', { action: 'wait', milliseconds: 400 });
  await pause(250);
  assert.equal(seenWindows().length, 0, 'the exposed window is not perceptible');
  assert.ok(visibleWindows().every((window) => !window.isFocusable()), 'the exposed window cannot be focused');
  await during;

  await host.command('chat', { action: 'fill', selector: '#name', value: 'Ada' });
  const clicked = JSON.stringify(await host.command('chat', { action: 'click', selector: '#go' }));
  assert.match(clicked, /Hello, Ada/, 'typing and clicking changed the page');

  // The screenshot is real and shows the page as it is now (blue), not a stale frame (green).
  const shot = (await host.command('chat', { action: 'screenshot' })) as DataHubScreenshot;
  const image = nativeImage.createFromDataURL(shot.dataUrl);
  assert.ok(!image.isEmpty() && shot.width > 100, 'the screenshot has content');
  const size = image.getSize();
  const bitmap = image.toBitmap();
  const offset = (Math.floor(size.height * 0.8) * size.width + Math.floor(size.width / 2)) * 4;
  const [blue, green, red] = [bitmap[offset], bitmap[offset + 1], bitmap[offset + 2]];
  assert.ok(blue > 120 && green < 80 && red < 80, `fresh frame expected, got rgb(${red},${green},${blue})`);
  assert.equal(visibleWindows().length, 0, 'hidden again after the screenshot');

  // The user opens the browser pane: it shows the very page the agent has been using.
  host.reveal('chat');
  assert.deepEqual(paneRequests, ['chat'], 'Show asks the app to open the pane');
  const docked = browser.setBounds('chat', { x: 300, y: 80, width: 800, height: 600 });
  assert.equal(docked.title, 'Greeted', 'the pane shows the same page, in the state the agent left it');
  assert.equal(appWindow.contentView.children.length, 1, 'the page moved into the app window');
  assert.equal(host.state('chat').inView, true);
  assert.equal(states.at(-1)?.inView, true, 'the change is published');
  const whileShown = JSON.stringify(await host.command('chat', { action: 'snapshot' }));
  assert.match(whileShown, /Hello, Ada/, 'the agent keeps working on the page while the pane shows it');

  // The user closes the pane: the page goes out of view again and is not paused.
  browser.setBounds('chat', null);
  assert.equal(appWindow.contentView.children.length, 0, 'the page left the app window');
  assert.deepEqual([host.state('chat').inView, host.state('chat').paused], [false, false]);
  const afterClose = JSON.stringify(await host.command('chat', { action: 'snapshot' }));
  assert.match(afterClose, /Hello, Ada/, 'work continues after the pane is closed');

  // An out-of-view page cannot reach a local host the user did not approve, by fetch, image or navigation.
  await host.command('chat', { action: 'navigate', url: `${origin}/probe` });
  await host.command('chat', { action: 'wait', milliseconds: 800 });
  const probe = JSON.stringify(await host.command('chat', { action: 'snapshot' }));
  assert.match(probe, /blocked/, 'the fetch was refused');
  assert.doesNotMatch(probe, /LEAK/);
  await assert.rejects(host.command('chat', { action: 'navigate', url: `${origin.replace('127.0.0.1', 'localhost')}/secret` }));
  assert.equal(secretHits, 0, 'no request reached the unapproved host');
  await assert.rejects(host.command('chat', { action: 'navigate', url: 'file:///etc/passwd' }));

  // The snapshot names the page's headings, so the agent can tell the main heading from the tab title.
  await host.command('chat', { action: 'navigate', url: `${origin}/heading` });
  const headed = JSON.stringify(await host.command('chat', { action: 'snapshot' }));
  assert.match(headed, /"headings":\[\{"level":1,"text":"Example Domain"\}\]/, 'the snapshot lists the page heading');

  // Another chat gets its own page, and closing the app window leaves nothing behind.
  getBrowserAccessPolicy().recordApproval('other', parseBrowserUrl(`${origin}/`));
  await host.command('other', { action: 'navigate', url: `${origin}/` });
  assert.equal(host.state('other').title, 'Start');
  assert.notEqual(host.state('chat').url, host.state('other').url, 'chats do not share a page');
  appWindow.destroy();
  await pause(100);
  assert.equal(BrowserWindow.getAllWindows().length, 0, 'closing the app window also removes the holding window');
}

main().then(
  () => { console.log('background browser smoke test passed'); server.close(); app.exit(0); },
  (error) => { console.error(error); server.close(); app.exit(1); }
);
