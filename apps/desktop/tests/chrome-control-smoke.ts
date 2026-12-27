/**
 * Who controls the agent's tab in the user's own Chrome, checked with the real extension in real Chrome:
 * the user's clicks, scrolling and keys are kept out while the agent works, the buttons in the tab move
 * control, the agent never sees its own cursor, and nothing stays on the page once the desktop is gone.
 */
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium, type Page } from 'playwright-core';
import type { BrowserCommand } from '@flexcrew/core/types/datahubBrowser.js';
import { resolveChromeBridgeSocketPath } from '@flexcrew/core/services/browser/chromeBridgeProtocol.js';
import { ChromeBridgeServer } from '../src/main/browser/chromeBridgeServer.js';
import { ChromeControl } from '../src/main/browser/chromeBridge/chromeControl.js';

const CHAT = 'chat';
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'fc-chrome-')));
const home = join(dir, 'home');
const profile = join(dir, 'profile');
const extension = join(dir, 'extension');
cpSync(resolve('../../native/chrome-extension'), extension, { recursive: true });
// Chrome takes a picture of a tab only with <all_urls> or after a click on the extension's icon. The shipped
// extension has only the click, which a test cannot make, so this copy gets the permission instead.
const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'));
writeFileSync(join(extension, 'manifest.json'), JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }));
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const until = async (check: () => unknown, what: string, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await pause(50)) if (await check()) return;
  throw new Error(`Timed out waiting for ${what}`);
};

const site = createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  // A strict policy, as many real sites have: the layer must not depend on inline styles or HTML strings.
  response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'nonce-x'; require-trusted-types-for 'script'");
  response.end(`<!doctype html><title>${request.url}</title><style nonce="x">body{margin:0;height:3000px;background:#fff}#go{position:absolute;left:100px;top:100px;width:120px;height:40px}#name{position:absolute;left:100px;top:200px}</style>
    <button id="go">0</button><input id="name"><dialog id="modal"><button id="inside">In dialog</button></dialog>
    <script>go.onclick = () => { go.textContent = Number(go.textContent) + 1; }; inside.onclick = () => { document.title = 'dialog clicked'; };</script>`);
});

/** Let this throwaway profile, and only it, start the bridge's native host. */
function registerNativeHost(): void {
  const hosts = join(profile, 'NativeMessagingHosts');
  mkdirSync(hosts, { recursive: true });
  const launcher = join(dir, 'host.sh');
  writeFileSync(launcher, `#!/bin/sh\nFLEXCREW_HOME='${home}' exec '${process.execPath}' '${join(extension, 'native-host.mjs')}'\n`);
  chmodSync(launcher, 0o700);
  // Chrome derives an unpacked extension's id from its folder.
  const id = [...createHash('sha256').update(extension).digest('hex').slice(0, 32)].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('');
  writeFileSync(join(hosts, 'com.flexcrew.browser_bridge.json'), JSON.stringify({ name: 'com.flexcrew.browser_bridge', description: 'test', path: launcher, type: 'stdio', allowed_origins: [`chrome-extension://${id}/`] }));
}

async function main(): Promise<void> {
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
  registerNativeHost();
  const bridge = new ChromeBridgeServer(resolveChromeBridgeSocketPath(home, process.platform), join(home, 'browser', 'chrome-bridge.token'));
  const control = new ChromeControl(bridge, () => {});
  bridge.start();
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome', headless: true, viewport: { width: 1000, height: 700 },
    ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'],
  });
  try {
    const session = await context.browser()!.newBrowserCDPSession();
    await session.send('Extensions.loadUnpacked' as never, { path: extension } as never);
    await until(() => bridge.getStatus().connected, 'the extension to connect', 15000);

    const command = (input: Record<string, unknown>) =>
      control.run(CHAT, undefined, input as BrowserCommand, (next) => bridge.executeCommand(next, () => {})) as Promise<Record<string, unknown>>;
    let page!: Page;
    const count = () => page.locator('#go').textContent().then(Number);
    const layer = () => page.locator('flexcrew-control').count();
    /** The bar sits at the bottom centre; its button is at the bar's right end. The shadow root is closed, so it is pressed by place. */
    const pressBar = async (fromCentre: number) => { await page.mouse.click(500 + fromCentre, 700 - 20 - 20); };

    // The first action opens the tab and takes control of it.
    control.beginTurn(CHAT);
    await command({ action: 'navigate', url });
    page = context.pages().find((candidate) => candidate.url() === url)!;
    assert.ok(page, 'the agent opened its tab');
    await until(layer, 'the layer in the tab');
    assert.equal(control.owner(CHAT), 'agent');

    // The user's own input does not reach the page; the agent's does.
    await page.mouse.click(160, 120);
    await page.mouse.move(300, 400);
    await page.mouse.wheel(0, 500);
    await pause(300);
    assert.equal(await count(), 0, 'a click is kept out');
    assert.equal(await page.evaluate(() => scrollY), 0, 'scrolling is kept out');
    // Also with the keyboard, and while the layer's own button has the focus.
    for (const key of ['PageDown', 'Tab', 'PageDown', 'ArrowDown', 'End']) await page.keyboard.press(key);
    await pause(300);
    assert.equal(await page.evaluate(() => scrollY), 0, 'scrolling with keys is kept out');
    await command({ action: 'click', selector: '#go' });
    assert.equal(await count(), 1, 'the agent can click');
    await command({ action: 'fill', selector: '#name', value: 'Ada' });
    await page.keyboard.type('xyz');
    assert.equal(await page.inputValue('#name'), 'Ada', 'typing is kept out');
    // Also when the page puts a dialog above everything.
    await page.evaluate(() => (document.querySelector('#modal') as HTMLDialogElement).showModal());
    const inside = (await page.locator('#inside').boundingBox())!;
    await page.mouse.click(inside.x + 5, inside.y + 5);
    assert.notEqual(await page.title(), 'dialog clicked', 'a click in a dialog is kept out');
    await page.evaluate(() => (document.querySelector('#modal') as HTMLDialogElement).close());

    // The agent sees neither the cursor nor the bar, in text or in pictures.
    const snapshot = await command({ action: 'snapshot' });
    assert.doesNotMatch(JSON.stringify(snapshot), /Take control|FlexCrew agent/);
    const accent = (dataUrl: string) => page.evaluate(async (source) => {
      const bytes = Uint8Array.from(atob(source.split(',')[1]), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const draw = canvas.getContext('2d')!;
      draw.drawImage(bitmap, 0, 0);
      const data = draw.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let found = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 79) < 12 && Math.abs(data[i + 1] - 70) < 12 && Math.abs(data[i + 2] - 229) < 12) found++;
      return found;
    }, dataUrl);
    const seen = await command({ action: 'screenshot' });
    assert.equal(await accent(String(seen.dataUrl)), 0, 'no cursor or bar in the agent\'s picture');
    const visible = await page.screenshot();
    if (process.env.FLEXCREW_TEST_SHOTS) writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'chrome-agent.png'), visible);
    assert.ok(await accent(`data:image/png;base64,${visible.toString('base64')}`) > 200, 'the user does see them');

    // A new document gets the layer again.
    await command({ action: 'navigate', url: `${url}two` });
    await until(layer, 'the layer after navigation');
    await page.mouse.click(160, 120);
    await pause(200);
    assert.equal(await count(), 0);

    // Take control in the tab: the page is the user's, and the agent waits.
    await pressBar(120);
    await until(() => control.owner(CHAT) === 'user', 'Take control in the tab');
    await pause(200);
    await page.mouse.click(160, 120);
    await until(async () => (await count()) === 1, 'the user\'s click after taking control');
    if (process.env.FLEXCREW_TEST_SHOTS) writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'chrome-user.png'), await page.screenshot());
    let settled = false;
    const held = command({ action: 'click', selector: '#go' }).finally(() => { settled = true; });
    await pause(400);
    assert.equal(settled, false, 'the agent waits');
    // Give it back: the held click is answered with how the page looks now.
    await pressBar(120);
    const answer = await held;
    assert.equal(answer.control, 'returned');
    assert.equal(answer.url, `${url}two`);
    assert.equal(await count(), 1, 'the held click was not made');
    await command({ action: 'click', selector: '#go' });
    assert.equal(await count(), 2, 'the agent carries on');

    // The turn's end frees the page. The user had taken this tab over, so it is not closed.
    control.endTurn(CHAT);
    await until(async () => !(await layer()), 'the layer to go');
    await bridge.closeAgentTabs();
    assert.equal(page.isClosed(), false, 'a tab the user took over is kept');

    // Losing the desktop while the agent has control must not leave the user locked out.
    control.beginTurn(CHAT);
    await command({ action: 'click', selector: '#go' });
    await until(layer, 'the layer in the next turn');
    bridge.stop();
    await until(async () => !(await layer()), 'the page to be freed when the desktop is gone');
    await page.mouse.click(160, 120);
    await until(async () => (await count()) === 4, 'the user\'s click with the desktop gone');
  } finally {
    bridge.stop();
    await context.close();
    site.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().then(
  () => { console.log('chrome control smoke test passed'); process.exit(0); },
  (error) => { console.error(error); process.exit(1); }
);
