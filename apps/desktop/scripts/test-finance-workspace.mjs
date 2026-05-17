/** Offline renderer smoke test using real Finance storage/import/calculation services. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'finance-renderer-'));
  const entry = join(home, 'entry.cjs');
  // Load the ESM harness after ready; awaiting ready at the ESM entry point can deadlock startup.
  writeFileSync(entry, `const { app } = require('electron'); app.setPath('userData', ${JSON.stringify(join(home, 'electron'))}); app.whenReady().then(() => import(${JSON.stringify(import.meta.url)})).catch(error => { console.error(error); app.exit(1); });`);
  const result = spawnSync(binary, [entry], {
    env: { ...process.env, FLEXCREW_HOME: home }, stdio: 'inherit', timeout: 60000,
  });
  if (result.error || result.signal) console.error(result.error ?? `Electron exited with signal ${result.signal}`);
  rmSync(home, { recursive: true, force: true });
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow, ipcMain } = await import('electron');
app.setPath('userData', join(process.env.FLEXCREW_HOME, 'electron'));
await app.whenReady();
const core = (file) => import(pathToFileURL(resolve(desktop, '../../packages/core/dist', file)).href);
const { FinanceStore } = await core('services/finance/store.js');
const { parseFinanceFile } = await core('services/finance/importFile.js');
const { preferencesSchema } = await core('services/settings/preferences.js');
const store = new FinanceStore();
const state = {
  sessionName: 'cowork-smoke', agentMode: 'cowork', model: 'offline-smoke',
  messages: [], processing: false, projectRoot: process.env.FLEXCREW_HOME,
  coworkProjects: [], deliverables: [], schedules: [], connectedDirs: [],
  workspaceFiles: [], contextFiles: [], todos: [], subagents: [],
  coworkWorkspaceFolder: null, codeWorkspaceFolder: null, designWorkspaceFolder: null,
  permissionMode: 'ask', contextUsage: { used: 0, total: 128000, remaining: 128000, percent: 0 },
  vmStatus: { ready: false, message: 'Offline test' },
};
const win = new BrowserWindow({ width: 1440, height: 1000, show: false,
  webPreferences: { preload: resolve(desktop, 'out/preload/index.mjs'), contextIsolation: true, sandbox: false },
});
win.webContents.on('console-message', (event) => { if (event.level === 'error') console.error(event.message); });
const update = () => { win.webContents.send('agent:state', state); return state; };
ipcMain.handle('agent:init', () => state);
ipcMain.handle('agent:get-state', () => state);
ipcMain.handle('agent:list-sessions', () => []);
ipcMain.handle('agent:list-commands', () => []);
ipcMain.handle('settings:get', () => ({
  revision: 0, providers: [], preferences: preferencesSchema.parse({}), needsSetup: false,
  secureStorage: true, storagePath: process.env.FLEXCREW_HOME, hasProxyPassword: false,
}));
ipcMain.handle('agent:set-mode', (_event, mode) => { state.agentMode = mode; state.sessionName = `${mode}-smoke`; return update(); });
ipcMain.handle('finance:list', () => store.list());
ipcMain.handle('finance:load', (_event, id) => store.load(id));
ipcMain.handle('finance:save', (_event, input) => store.save(input));
ipcMain.handle('finance:select', (_event, id) => { state.sessionName = `finance-${id}`; state.agentMode = 'finance'; return update(); });
ipcMain.handle('finance:pick-import', () => parseFinanceFile('bank.csv', new TextEncoder().encode('Posted Date,Memo,Value\n2026-03-01,Client,1000\n2026-03-02,Hosting,-100')));
let asked = false;
ipcMain.handle('finance:ask', (_event, id, revision) => { const saved = store.load(id); if (saved.revision !== revision) throw new Error('Stale revision'); asked = true; return state; });
const evaluate = (code) => win.webContents.executeJavaScript(code);
async function waitFor(code, message) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await evaluate(code)) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error(message);
}
async function click(text) {
  const name = JSON.stringify(text);
  const button = `Array.from(document.querySelectorAll('button')).find(b => (b.getAttribute('aria-label') === ${name} || b.textContent.trim() === ${name}) && !b.disabled)`;
  await waitFor(`!!(${button})`, `Button unavailable: ${text}`);
  await evaluate(`(${button}).click()`);
}
async function input(label, value) {
  await waitFor(`(() => { const label = Array.from(document.querySelectorAll('label')).find(l => l.querySelector('span')?.textContent.trim() === ${JSON.stringify(label)}); return label && !label.querySelector('input,textarea')?.disabled; })()`, `Input unavailable: ${label}`);
  await evaluate(`(() => { const label = Array.from(document.querySelectorAll('label')).find(l => l.querySelector('span')?.textContent.trim() === ${JSON.stringify(label)}); const input = label.querySelector('input,textarea'); const prototype = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
}
try {
  await win.loadFile(resolve(desktop, 'out/renderer/index.html'));
  await click('Finance');
  await click('Explore sample business');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 1')`, 'Workspace did not save');
  await input('Category', 'Payroll');
  await input('Monthly limit', '8000');
  await click('Set budget');
  await input('Starting cash', '10000');
  await click('Add scenario');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 2')`, 'Plans did not save');
  await waitFor(`['Budget Guard', 'What-if Studio'].every(title => Array.from(document.querySelectorAll('h2')).filter(h => h.textContent === title).length === 1)`, 'Planning panels were duplicated');
  const saved = store.list()[0];
  if (store.load(saved.id).budgets.length !== 1 || store.load(saved.id).scenarios.length !== 1) throw new Error('Planning data missing');
  await click('Why did spending change in the latest month?');
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.getAttribute('aria-label') === 'Why did spending change in the latest month?' && !b.disabled)`, 'Finance question did not finish');
  if (!asked) throw new Error('Ask Finance did not invoke the agent endpoint');
  await win.reload();
  await click('Finance');
  await waitFor(`document.body.innerText.includes('Saved revision 2')`, 'Workspace did not restore after reload');
  await click('Import CSV / XLSX');
  await click('Use mapped data');
  await waitFor(`document.body.innerText.includes('bank.csv') && document.body.innerText.includes('Unsaved changes')`, 'Mapped import did not create a draft');
  console.log('Finance renderer smoke passed: save/restore, budgets, scenarios, mapped import, and Ask Finance dispatch.');
  app.exit(0);
} catch (error) {
  console.error(error);
  console.error(await evaluate(`JSON.stringify({ alerts: Array.from(document.querySelectorAll('[role="alert"],[role="status"]')).map(e => e.textContent) })`));
  app.exit(1);
}
