/** Offline desktop smoke test: onboarding, model discovery, settings navigation and MCP forms. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'settings-renderer-'));
  const entry = join(home, 'entry.cjs');
  writeFileSync(entry, `const {app}=require('electron');app.setPath('userData',${JSON.stringify(join(home, 'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(e=>{console.error(e);app.exit(1)});`);
  const result = spawnSync(binary, [entry], { cwd: desktop, env: { ...process.env, FLEXCREW_HOME: home }, stdio: 'inherit', timeout: 60000 });
  if (result.error || result.signal) console.error(result.error ?? result.signal);
  rmSync(home, { recursive: true, force: true });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow, ipcMain } = await import('electron');
await app.whenReady();
const { preferencesSchema } = await import(pathToFileURL(resolve(desktop, '../../packages/core/dist/services/settings/preferences.js')).href);
const state = {
  sessionName: 'cowork-settings-test', agentMode: 'cowork', model: 'openai:initial',
  messages: [], processing: false, projectRoot: process.env.FLEXCREW_HOME,
  coworkProjects: [], deliverables: [], schedules: [], connectedDirs: [], workspaceFiles: [], contextFiles: [], todos: [], subagents: [],
  coworkWorkspaceFolder: null, codeWorkspaceFolder: null, designWorkspaceFolder: null,
  permissionMode: 'ask', contextUsage: { used: 0, total: 128000, remaining: 128000, percent: 0 }, vmStatus: { ready: false, message: 'Offline test' },
};
let settings = { revision: 0, providers: [], preferences: preferencesSchema.parse({}), hasProxyPassword: false, needsSetup: true, secureStorage: true, storagePath: join(process.env.FLEXCREW_HOME, 'settings') };
let integrations = { revision: '0', projectRoot: state.projectRoot, plugins: [{ name: 'Test plugin', root: '/test/plugin', enabled: true, tools: 2, skills: 1 }], servers: [] };
const win = new BrowserWindow({ width: 1360, height: 1000, show: false, webPreferences: { preload: resolve(desktop, 'out/preload/index.mjs'), contextIsolation: true, sandbox: false } });
const update = () => { win.webContents.send('agent:state', state); return state; };
ipcMain.handle('agent:init', () => state);
ipcMain.handle('agent:get-state', () => state);
ipcMain.handle('agent:set-mode', (_e, mode) => { state.agentMode = mode; return update(); });
ipcMain.handle('agent:list-sessions', () => []);
ipcMain.handle('agent:list-commands', () => []);
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:local-agents', () => ({ platform: process.platform, apps: [], agents: [] }));
ipcMain.handle('settings:models', (_e, id) => ({ models: id === 'anthropic' ? [{ id: 'claude-a', name: 'Claude A' }, { id: 'claude-b', name: 'Claude B' }] : [{ id: 'chat-a', name: 'Chat A' }, { id: 'chat-b', name: 'Chat B' }], fetchedAt: new Date().toISOString(), cached: false }));
let ollamaRunning = false;
ipcMain.handle('settings:ollama', () => ({ platform: 'darwin', endpoint: 'http://127.0.0.1:11434', state: ollamaRunning ? 'running' : 'installed', models: ollamaRunning ? [{ id: 'local:latest', name: 'Local model' }] : [], instructions: 'Choose an installed model.', downloadUrl: 'https://ollama.com/download' }));
ipcMain.handle('settings:save-preferences', (_e, input) => {
  settings = { ...settings, revision: settings.revision + 1, preferences: preferencesSchema.parse(input) };
  win.webContents.send('settings:changed'); return settings;
});
ipcMain.handle('settings:save-provider', (_e, input) => {
  if (input.revision !== settings.revision) throw new Error('Stale settings');
  settings = { ...settings, revision: settings.revision + 1, defaultProvider: input.makeDefault || !settings.defaultProvider ? input.id : settings.defaultProvider, needsSetup: false,
    providers: [...settings.providers.filter(p => p.id !== input.id), { ...settings.providers.find(p => p.id === input.id), id: input.id, model: input.model, endpoint: input.endpoint, ...(input.enabledModels ? { enabledModels: input.enabledModels } : {}), ...(input.modelNames ? { modelNames: input.modelNames } : {}), hasKey: true, source: 'saved' }] };
  const selected = settings.providers.find(p => p.id === settings.defaultProvider); state.model = `${selected.id}:${selected.model}`; update(); win.webContents.send('settings:changed'); return settings;
});
ipcMain.handle('settings:integrations', () => integrations);
ipcMain.handle('settings:reload-integrations', () => integrations);
ipcMain.handle('settings:toggle-plugin', (_e, root, enabled) => { integrations.plugins[0].enabled = enabled; return integrations; });
ipcMain.handle('settings:connector-catalog', () => []);
ipcMain.handle('settings:test-connector', () => ({ ok: true, toolCount: 3, toolNames: ['tool1', 'tool2', 'tool3'] }));
ipcMain.handle('settings:save-mcp', (_e, input) => { integrations = { ...integrations, revision: '1', servers: [{ ...input, secretNames: [], connected: true, tools: 3, failed: false }] }; return integrations; });
ipcMain.handle('settings:remove-mcp', () => { integrations.servers = []; return integrations; });
const evaluate = code => win.webContents.executeJavaScript(code).catch(() => { throw new Error(`Renderer evaluation failed: ${code.slice(0, 180)}`); });
async function waitFor(code, message) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) { if (await evaluate(code)) return; await new Promise(done => setTimeout(done, 50)); }
  throw new Error(message);
}
async function click(text) {
  const selector = `Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled&&b.getClientRects().length)`;
  await waitFor(`!!(${selector})`, `Button unavailable: ${text}`); await evaluate(`(${selector}).click()`);
}
async function input(label, value) {
  const selector = `Array.from(document.querySelectorAll('label')).find(l=>l.textContent.trim().startsWith(${JSON.stringify(label)})&&l.getClientRects().length)?.querySelector('input,textarea')`;
  await waitFor(`!!(${selector})`, `Input unavailable: ${label}`);
  await evaluate(`(()=>{const e=${selector};Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
}
try {
  await win.loadFile(resolve(desktop, 'out/renderer/index.html'));
  await waitFor(`document.body.innerText.includes('Welcome to FlexCrew')`, 'Onboarding missing');
  await click('OllamaRun locally');
  await waitFor(`document.body.innerText.includes('Ollama is installed')`, 'Initial Ollama state missing');
  ollamaRunning = true;
  await waitFor(`document.body.innerText.includes('Ollama is running')`, 'Ollama status did not refresh automatically');
  await click('OpenAISet up');
  await input('API key', 'offline-test-key');
  await click('Test connection & refresh models');
  await waitFor(`document.body.innerText.includes('2 models')`, 'Models did not load');
  await evaluate(`Array.from(document.querySelectorAll('summary')).find(e=>e.textContent==='Add a model ID manually').click()`);
  await input('Custom model ID', 'unlisted-test-model');
  if (await evaluate(`!!document.querySelector('[aria-label="Enable unlisted-test-model"]')`)) throw new Error('Typing a custom ID changed the model library before Add was clicked');
  await click('Add custom model ID');
  await waitFor(`!!document.querySelector('[aria-label="Enable unlisted-test-model"]')`, 'Custom model was not added');
  if (!await evaluate(`document.body.innerText.includes('model ID not verified')`)) throw new Error('Custom model ID was incorrectly presented as verified');
  await evaluate(`document.querySelector('[aria-label="Enable unlisted-test-model"]').click()`);
  await evaluate(`(()=>{window.__providerConfirmCount=0;window.confirm=()=>{window.__providerConfirmCount++;return false;};return true;})()`);
  await click('AnthropicSet up');
  await input('API key', 'anthropic-draft-key');
  await click('Test connection & refresh models');
  await waitFor(`document.querySelector('[aria-label="Enable claude-b"]')`, 'Second provider models missing');
  await evaluate(`document.querySelector('[aria-label="Enable claude-b"]').click()`);
  await click('OpenAIUnsaved changes');
  if (!await evaluate(`Array.from(document.querySelectorAll('input[type="password"]')).some(e=>e.getClientRects().length&&e.value==='offline-test-key')`)) throw new Error('OpenAI draft key lost when changing providers');
  if (await evaluate(`window.__providerConfirmCount`) !== 0) throw new Error('Provider switching requested draft discard');
  await click('Save OpenAI');
  await waitFor(`document.body.innerText.includes('Saved providers')`, 'Provider save did not finish');
  if (!await evaluate(`!!document.querySelector('[role="dialog"]')`)) throw new Error('Saving one provider closed setup too early');
  await click('AnthropicUnsaved changes');
  if (!await evaluate(`Array.from(document.querySelectorAll('input[type="password"]')).some(e=>e.getClientRects().length&&e.value==='anthropic-draft-key')`)) throw new Error('Saving OpenAI erased the Anthropic draft');
  if (await evaluate(`document.querySelector('[aria-label="Enable claude-b"]').getAttribute('aria-checked')`) !== 'false') throw new Error('Second provider model selections were lost');
  await click('Save all & finish setup');
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'Setup did not finish');
  if (settings.providers.length !== 2) throw new Error('Multiple providers were not saved');
  await evaluate(`document.querySelector('summary[aria-label="User menu"]').click()`);
  await click('Settings');
  await waitFor(`document.body.innerText.includes('Models & providers')`, 'Settings missing');
  await click('General');
  await waitFor(`document.querySelector('[role="switch"][aria-label="Stream responses"]')`, 'General preferences missing');
  await evaluate(`document.querySelector('[role="switch"][aria-label="Stream responses"]').click()`);
  await click('Save preferences');
  await waitFor(`document.body.innerText.includes('Preferences saved')`, 'Preferences did not save');
  if (settings.preferences.stream !== false) throw new Error('General switch was not persisted');
  await click('Plugins');
  await waitFor(`document.body.innerText.includes('Test plugin')`, 'Plugins missing');
  await click('Disable');
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Enable')`, 'Plugin did not disable');
  await click('Connectors'); await click('Add connector');
  await input('Name', 'test-service'); await input('Server URL', 'https://example.com/mcp');
  await click('Save & connect');
  await waitFor(`document.body.innerText.includes('Connected · 3 tools')`, 'MCP connection missing');
  await click('MCP servers');
  await waitFor(`document.body.innerText.includes('test-service')`, 'Shared connection missing');
  await click('Models & providers');
  await waitFor(`document.body.innerText.includes('Key available')`, 'Saved key status missing');
  const password = await evaluate(`document.querySelector('input[type="password"]').value`);
  if (password) throw new Error('Saved key leaked into renderer');
  await waitFor(`document.querySelector('[role="switch"][aria-label="Enable chat-b"]')`, 'Model toggle list missing');
  await evaluate(`document.querySelector('[role="switch"][aria-label="Enable chat-b"]').click()`);
  await click('Save OpenAI');
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='OpenAIDefault')`, 'Provider changes did not finish saving');
  await waitFor(`document.querySelector('[role="switch"][aria-label="Enable chat-b"]')?.getAttribute('aria-checked')==='false'`, 'Model toggle did not persist');
  if (settings.providers.find(p => p.id === 'openai').enabledModels.includes('chat-b')) throw new Error('Disabled model still enabled');
  await evaluate(`document.querySelector('[role="switch"][aria-label="Enable chat-b"]').click()`);
  await click('Save OpenAI');
  await waitFor(`document.querySelector('[role="switch"][aria-label="Enable chat-b"]')?.getAttribute('aria-checked')==='true'`, 'Model did not re-enable');
  await new Promise(done => setTimeout(done, 500));
  const geometry = await evaluate(`(()=>{const e=document.querySelector('[role="dialog"]');const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,viewport:[innerWidth,innerHeight],title:e.querySelector('h2')?.textContent};})()`);
  console.log('Settings layout:', geometry);
  if (geometry.x < 0 || geometry.y < 0 || geometry.x + geometry.width > geometry.viewport[0] + 1 || geometry.y + geometry.height > geometry.viewport[1] + 1) throw new Error('Settings dialog extends outside the viewport');
  const screenshot = join(tmpdir(), 'flexcrew-settings-preview.png');
  writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());
  await evaluate(`Array.from(document.querySelectorAll('h3')).find(e=>e.textContent==='Model library').closest('section').scrollIntoView({block:'start'})`);
  await new Promise(done => setTimeout(done, 300));
  writeFileSync(join(tmpdir(), 'flexcrew-model-library-preview.png'), (await win.webContents.capturePage()).toPNG());
  await click('Back to workspace');
  const openPicker = async label => {
    await waitFor(`Array.from(document.querySelectorAll('button[role="combobox"][aria-label=${JSON.stringify(label)}]')).some(e=>!e.disabled)`, `Picker unavailable: ${label}`);
    await evaluate(`Array.from(document.querySelectorAll('button[role="combobox"][aria-label=${JSON.stringify(label)}]')).find(e=>!e.disabled).click()`);
  };
  const searchPicker = async (label, query) => {
    await waitFor(`!!document.querySelector('input[aria-label=${JSON.stringify(label)}]')`, `Search unavailable: ${label}`);
    await evaluate(`(()=>{const e=document.querySelector('input[aria-label=${JSON.stringify(label)}]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(query)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  };
  await openPicker('Provider');
  await searchPicker('Search providers', 'anthro');
  await waitFor(`document.querySelectorAll('[role="option"]').length===1&&!!document.querySelector('[role="option"][data-value="anthropic"]')`, 'Provider search did not filter');
  await evaluate(`document.querySelector('[role="option"][data-value="anthropic"]').click()`);
  await waitFor(`!!document.querySelector('input[aria-label="Search models"]')`, 'Choosing provider did not open its model list');
  await waitFor(`!!document.querySelector('[role="option"][data-value="claude-a"]')`, 'Provider model list missing');
  if (await evaluate(`!!document.querySelector('[role="option"][data-value="claude-b"]')`)) throw new Error('Disabled model appeared in picker');
  await evaluate(`document.querySelector('input[aria-label="Search models"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await openPicker('Provider');
  await searchPicker('Search providers', 'openai');
  await evaluate(`document.querySelector('[role="option"][data-value="openai"]').click()`);
  await waitFor(`!!document.querySelector('input[aria-label="Search models"]')`, 'OpenAI model picker did not open');
  await searchPicker('Search models', 'chat-b');
  await waitFor(`document.querySelectorAll('[role="option"]').length===1&&!!document.querySelector('[role="option"][data-value="chat-b"]')`, 'Model ID search did not filter');
  await evaluate(`(()=>{const e=document.querySelector('input[aria-label="Search models"]');e.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));})()`);
  await waitFor(`Array.from(document.querySelectorAll('button[role="combobox"][aria-label="Model"]')).every(e=>e.textContent.trim()==='Chat B')`, 'Model pickers did not synchronize');
  if (state.model !== 'openai:chat-b') throw new Error('Selected model did not reach the runtime');
  await openPicker('Model');
  await searchPicker('Search models', 'no-matching-model');
  await waitFor(`document.body.innerText.includes('No models found.')`, 'Empty search feedback missing');
  await evaluate(`document.querySelector('input[aria-label="Search models"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  if (state.model !== 'openai:chat-b') throw new Error('Escape changed the selected model');
  state.processing = true; update();
  await waitFor(`Array.from(document.querySelectorAll('button[role="combobox"][aria-label="Provider"],button[role="combobox"][aria-label="Model"]')).every(e=>e.disabled)`, 'Pickers were not disabled while processing');
  state.processing = false; update();
  await new Promise(done=>setTimeout(done,300));
  await evaluate(`Array.from(document.querySelectorAll('button[role="combobox"][aria-label="Model"]')).at(-1).click()`);
  await new Promise(done=>setTimeout(done,300));
  writeFileSync(join(tmpdir(),'flexcrew-searchable-picker-preview.png'),(await win.webContents.capturePage()).toPNG());
  console.log(`Settings renderer smoke passed: searchable provider/model pickers, keyboard selection, disabled-model filtering, processing guards, provider drafts and settings flows. Preview: ${screenshot}`);
  app.exit(0);
} catch (error) {
  console.error(error);
  console.error(await evaluate(`JSON.stringify({alerts:Array.from(document.querySelectorAll('[role="alert"],[role="status"]')).map(e=>e.textContent),dialog:document.querySelector('[role="dialog"]')?.textContent})`));
  app.exit(1);
}
