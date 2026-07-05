import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { appControlTool } from '../../../src/tools/appControl/index.js';
import { CoreTool } from '../../../src/tools/base.js';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { setApprovalProjectRoot, setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { getAppControlManager, setAppControlManager } from '../../../src/services/appControl/runtime.js';
import { activeTasks } from '../../../src/tools/task/activeTasks.js';

/**
 * End-to-end check against a real Electron app through the real adapters (protected shell launch,
 * loopback probing, Playwright over CDP). Skipped where no Electron binary or display is available.
 */
function findElectron(): string | undefined {
  try {
    const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../apps/desktop/package.json');
    const binary = createRequire(desktop)('electron') as unknown;
    return typeof binary === 'string' && fs.existsSync(binary) ? binary : undefined;
  } catch {
    return undefined;
  }
}

const electron = findElectron();
const hasDisplay = process.platform !== 'linux' || Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);

const MAIN_JS = `
const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 640, height: 480, show: false, webPreferences: { backgroundThrottling: false } });
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
`;

const INDEX_HTML = `<!doctype html><html><head><title>Tiny App</title></head><body>
<h1>Tiny App</h1>
<label>Name <input id="name" /></label>
<select aria-label="Colour"><option value="red">Red</option><option value="blue">Blue</option></select>
<button id="greet">Greet</button>
<p id="out"></p>
<a href="second.html">Second page</a>
<script>
  document.getElementById('greet').addEventListener('click', () => {
    const name = document.getElementById('name').value;
    document.getElementById('out').textContent = 'Hello, ' + name + ' (' + document.querySelector('select').value + ')';
    console.log('greeted ' + name);
  });
</script></body></html>`;

const SECOND_HTML = '<!doctype html><html><head><title>Second</title></head><body><h1>Second page</h1><button>Back</button></body></html>';

const call = async (input: Record<string, unknown>) => appControlTool.invoke(input as never) as Promise<unknown>;
const ref = (snapshot: string, line: RegExp): string => {
  const match = snapshot.split('\n').find((text) => line.test(text))?.match(/\[ref=([A-Za-z0-9]+)\]/);
  if (!match) throw new Error(`No ref for ${line} in:\n${snapshot}`);
  return match[1];
};

describe.skipIf(!electron || !hasDisplay)('app_control with a real Electron app', () => {
  let root: string;
  let home: string;
  const previousHome = process.env.FLEXCREW_HOME;
  const approvals: string[] = [];

  beforeAll(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-appctl-electron-')));
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-appctl-home-'));
    process.env.FLEXCREW_HOME = home;
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'tiny-app', main: 'main.js' }));
    fs.writeFileSync(path.join(root, 'main.js'), MAIN_JS);
    fs.writeFileSync(path.join(root, 'index.html'), INDEX_HTML);
    fs.writeFileSync(path.join(root, 'second.html'), SECOND_HTML);
    CoreTool.setWorkspace(new Workspace(root));
    setApprovalProjectRoot(root);
    setAppControlManager(null);
    setGlobalApprovalHandler(async (_type, details) => {
      approvals.push(details);
      return [true, 'approved by user', false];
    });
  });

  afterAll(async () => {
    await getAppControlManager().closeAll();
    setAppControlManager(null);
    setGlobalApprovalHandler(null);
    setApprovalProjectRoot(null as never);
    activeTasks.clear();
    if (previousHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = previousHome;
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('launches, reads, drives, navigates and closes the app', async () => {
    const launched = String(await call({ action: 'launch', executable: electron, args: ['.'], timeout_ms: 60_000 }));
    expect(launched, launched).toContain('[OK] Launched app_1');
    expect(approvals[0]).toContain('--remote-debugging-port=');
    const [info] = getAppControlManager().list('default');
    const profile = /--user-data-dir='([^']+)'/.exec(info.command)?.[1];
    expect(profile && fs.existsSync(path.dirname(profile))).toBe(true);

    await call({ action: 'wait_for', text: 'Tiny App' });
    let snapshot = String(await call({ action: 'snapshot' }));
    expect(snapshot).toContain('Title: Tiny App');
    expect(snapshot).toMatch(/button "Greet" \[ref=/);

    expect(String(await call({ action: 'type', ref: ref(snapshot, /textbox/), text: 'Ada' }))).toContain('[OK]');
    expect(String(await call({ action: 'select', role: 'combobox', name: 'Colour', values: ['blue'] }))).toContain('[OK]');
    expect(String(await call({ action: 'click', ref: ref(snapshot, /button "Greet"/) }))).toContain('[OK]');
    expect(String(await call({ action: 'wait_for', text: 'Hello, Ada (blue)' }))).toContain('[OK]');
    expect(String(await call({ action: 'evaluate', expression: 'document.getElementById("out").textContent' }))).toContain('Hello, Ada (blue)');
    expect(String(await call({ action: 'console' }))).toContain('greeted Ada');

    const screenshot = (await call({ action: 'screenshot' })) as { type: string; image_url?: { url: string } }[];
    expect(screenshot[1].image_url?.url.startsWith('data:image/jpeg;base64,')).toBe(true);

    // Navigating makes the old refs stale; a fresh snapshot makes the new page usable.
    const staleRef = ref(snapshot, /button "Greet"/);
    await call({ action: 'click', ref: ref(snapshot, /link "Second page"/) });
    await call({ action: 'wait_for', text: 'Second page' });
    expect(String(await call({ action: 'click', ref: staleRef }))).toMatch(/\[ERROR\].*(stale|snapshot)/);
    snapshot = String(await call({ action: 'snapshot' }));
    expect(snapshot).toContain('Title: Second');
    expect(String(await call({ action: 'network' }))).toContain('second.html');

    expect(String(await call({ action: 'close' }))).toContain('[OK] Closed app_1');
    expect(getAppControlManager().list('default')).toHaveLength(0);
    expect(profile && fs.existsSync(path.dirname(profile))).toBe(false);
    // The whole process group is gone, not just the shell that started it.
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(() => process.kill(info.pid!, 0)).toThrow();
  }, 120_000);
});
