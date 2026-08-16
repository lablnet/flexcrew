/** Offline renderer smoke test: import a ChatGPT export from Settings → Chat history with the real core import. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'chat-import-renderer-'));
  const entry = join(home, 'entry.cjs');
  // Load the ESM harness after ready; awaiting ready at the ESM entry point can deadlock startup.
  writeFileSync(entry, `const { app } = require('electron'); app.setPath('userData', ${JSON.stringify(join(home, 'electron'))}); app.whenReady().then(() => import(${JSON.stringify(import.meta.url)})).catch(error => { console.error(error); app.exit(1); });`);
  const result = spawnSync(binary, [entry], { env: { ...process.env, FLEXCREW_HOME: home }, stdio: 'inherit', timeout: 60000 });
  if (result.error || result.signal) console.error(result.error ?? `Electron exited with signal ${result.signal}`);
  rmSync(home, { recursive: true, force: true });
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow, ipcMain } = await import('electron');
app.setPath('userData', join(process.env.FLEXCREW_HOME, 'electron'));
await app.whenReady();
const core = (file) => import(pathToFileURL(resolve(desktop, '../../packages/core/dist', file)).href);
// jszip is a core dependency; resolve it from there rather than adding it to the desktop app.
const JSZip = createRequire(resolve(desktop, '../../packages/core/package.json'))('jszip');
const { parseExportInWorker } = await core('services/chatImport/parseClient.js');
const { buildChatImportPreview, importChatExport, importedSessionName } = await core('services/chatImport/importer.js');
const { SqliteSessionAdapter } = await core('services/storage/providers/sqlite/sqliteProvider.js');
const { preferencesSchema } = await core('services/settings/preferences.js');

const sessions = new SqliteSessionAdapter(process.env.FLEXCREW_HOME);
// A small ChatGPT export: one visible thread, with an edited first question (a branch).
const conversation = {
  id: 'smoke-1', title: 'Trip to Hunza', create_time: 1_710_000_000, update_time: 1_710_000_600, current_node: 'a1',
  mapping: {
    root: { parent: null, children: ['u1'], message: null },
    u1: { parent: 'root', children: ['a1'], message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['Plan a 5 day trip to Hunza'] }, create_time: 1_710_000_000 } },
    a1: { parent: 'u1', children: [], message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['Day 1: Karimabad.'] }, create_time: 1_710_000_600 } },
  },
};
const zip = new JSZip();
zip.file('conversations.json', JSON.stringify([conversation]));
zip.file('chat.html', '<html></html>');
const exportFile = join(process.env.FLEXCREW_HOME, 'chatgpt-export.zip');
writeFileSync(exportFile, await zip.generateAsync({ type: 'uint8array' }));

const state = {
  sessionName: 'chat-smoke', agentMode: 'chat', model: 'offline-smoke', messages: [], processing: false, projectRoot: process.env.FLEXCREW_HOME,
  coworkProjects: [], deliverables: [], schedules: [], connectedDirs: [], workspaceFiles: [], contextFiles: [], todos: [], subagents: [],
  coworkWorkspaceFolder: null, codeWorkspaceFolder: null, designWorkspaceFolder: null, permissionMode: 'ask',
  contextUsage: { used: 0, total: 128000, remaining: 128000, percent: 0 }, vmStatus: { ready: false, message: 'Offline test' },
};
const win = new BrowserWindow({ width: 1440, height: 1000, show: false, webPreferences: { preload: resolve(desktop, 'out/preload/index.cjs'), contextIsolation: true, sandbox: false } });
win.webContents.on('console-message', (event) => { if (event.level === 'error') console.error(event.message); });
const update = () => { win.webContents.send('agent:state', state); return state; };
ipcMain.handle('agent:init', () => state);
ipcMain.handle('agent:get-state', () => state);
ipcMain.handle('agent:list-sessions', () => sessions.list());
ipcMain.handle('agent:list-commands', () => []);
ipcMain.handle('settings:get', () => ({ revision: 0, providers: [], preferences: preferencesSchema.parse({}), needsSetup: false, secureStorage: true, storagePath: process.env.FLEXCREW_HOME, hasProxyPassword: false }));
let switchedTo = null;
ipcMain.handle('agent:switch-session', (_event, name) => { switchedTo = name; state.sessionName = name; state.messages = []; return update(); });
// Same routing as main/ipc/chatImportHandlers.ts, against the real core parser and storage.
let pending = null;
ipcMain.handle('chat-import:pick', async () => {
  // The real worker bundle the app ships (out/main/chatImportWorker.js), on a real file.
  const parsed = await parseExportInWorker(resolve(desktop, 'out/main/chatImportWorker.js'), exportFile, 'chatgpt-export.zip');
  pending = { token: 'smoke-token', parsed };
  return buildChatImportPreview(parsed, 'chatgpt-export.zip', pending.token, sessions);
});
ipcMain.handle('chat-import:confirm', (_event, token) => {
  if (!pending || token !== pending.token) throw new Error('Choose the export file again.');
  const { parsed } = pending;
  pending = null;
  return importChatExport(parsed, sessions);
});
ipcMain.handle('chat-import:cancel', () => { pending = null; });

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
  await waitFor(`(() => { const button = ${button}; if (!button) return false; button.click(); return true; })()`, `Button unavailable: ${text}`);
  console.log(`  clicked: ${text}`);
}
const bodyHas = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;

try {
  await win.loadFile(resolve(desktop, 'out/renderer/index.html'));
  const openChatHistory = async () => {
    await click('Settings');
    await click('Chat history');
  };
  await openChatHistory();
  await waitFor(`${bodyHas('Import from ChatGPT or Claude')} && ${bodyHas('Get your ChatGPT export')}`, 'Import card did not show the export steps');
  await click('Choose export file…');
  await waitFor(`${bodyHas('ChatGPT export with 1 chat and 2 messages from 2024-03-09.')} && ${bodyHas('Trip to Hunza')}`, 'Preview did not show the export summary');
  await click('Import chats');
  await waitFor(bodyHas('Imported 1 chat into Chat.'), 'Import did not finish');
  const name = importedSessionName('chatgpt', 'smoke-1');
  const saved = sessions.list().find((meta) => meta.name === name);
  if (!saved || saved.title !== 'Trip to Hunza' || saved.updatedAt !== '2024-03-09T16:10:00.000Z' || saved.messageCount !== 2) throw new Error(`Imported chat not stored as expected: ${JSON.stringify(saved)}`);
  await click('Open the newest chat');
  await waitFor(`!${bodyHas('Back to app')}`, 'Opening the imported chat did not leave Settings');
  if (switchedTo !== name) throw new Error(`Opened ${switchedTo} instead of the imported chat`);
  // A second import of the same export adds nothing.
  await openChatHistory();
  await click('Choose export file…');
  await waitFor(bodyHas('Everything in this export is already imported.'), 'Re-import was not recognised');
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === 'Import chats' && b.disabled)`, 'Import stayed enabled for an already imported export');
  await click('Cancel');
  await click('Choose export file…');
  await click('Cancel');
  if (sessions.list().length !== 1) throw new Error('Re-import created duplicates');
  // Without a fresh preview the import button is gone; the earlier result stays until a new choice.
  if (pending) throw new Error('Cancel left the export pending in the host');
  console.log('Chat import renderer smoke passed: export steps, preview, import into Chat with original title and date, duplicate-safe re-import, and cancel.');
  sessions.close();
  app.exit(0);
} catch (error) {
  console.error(error);
  console.error(await evaluate(`JSON.stringify({ buttons: Array.from(document.querySelectorAll("button")).map(b => (b.getAttribute("aria-label") || b.textContent.trim()).slice(0,40) + (b.disabled ? " [disabled]" : "")).filter(Boolean), body: document.body.innerText.slice(0, 1500) })`));
  sessions.close();
  app.exit(1);
}
