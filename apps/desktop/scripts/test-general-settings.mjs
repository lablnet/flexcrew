/** Real desktop behavior against a local OpenAI-compatible fixture; no cloud calls or real credentials. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  for (const mode of ['chat','cowork','build']) {
    const home = mkdtempSync(join(tmpdir(), 'general-behavior-'));
    const entry = join(home, 'entry.cjs');
    writeFileSync(entry, `const {app}=require('electron');app.setPath('userData',${JSON.stringify(join(home,'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(()=>app.exit(1));`);
    const result = spawnSync(binary, [entry, mode], { cwd: desktop, env: { ...process.env, FLEXCREW_HOME: home }, stdio: 'inherit', timeout: 45000 });
    rmSync(home, { recursive: true, force: true });
    if (result.status !== 0) { console.error(result.error ?? `General behavior test failed for ${mode}`); process.exit(1); }
  }
  process.exit(0);
}
const { app, BrowserWindow } = await import('electron');
const core = filename => import(pathToFileURL(resolve(desktop, '../../packages/core/dist', filename)).href);
const mode = process.argv.at(-1);
const { SettingsStore } = await core('services/settings/store.js');
const store = new SettingsStore(); const settings = store.read();
store.save({ ...settings, preferences: { ...settings.preferences, defaultMode: mode } }, settings.revision);
let server;
try {
  await import(pathToFileURL(resolve(desktop, 'out/main/index.js')).href);
  const deadline = Date.now() + 15000;
  let win; let state;
  while (Date.now() < deadline) {
    win = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('index.html'));
    if (win && !win.webContents.isLoading()) {
      state = await win.webContents.executeJavaScript('window.agentApi?.getState()');
      if (state) break;
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(state, 'Desktop agent did not initialize'); assert.equal(state.agentMode, mode);
  const tab = mode === 'build' ? 'Code' : mode === 'chat' ? 'Chat' : 'Cowork';
  await new Promise(resolve => setTimeout(resolve, 200));
  const selected = await win.webContents.executeJavaScript(`Array.from(document.querySelectorAll('aside button')).find(e=>e.textContent.trim()===${JSON.stringify(tab)})?.className`);
  assert.ok(selected?.split(/\s+/).includes('text-white'), `Startup tab ${tab} was not selected`);
  if (mode !== 'chat') { console.log(`Start in ${mode}: verified real runtime and selected tab.`); app.exit(0); }
  else {
  let requests = 0;
  server = createServer((request, response) => {
    if (request.method === 'GET') { response.setHeader('Content-Type','application/json'); response.end(JSON.stringify({ data: [{ id: 'fixture-chat' }] })); return; }
    let body = ''; request.on('data', chunk => body += chunk);
    request.on('end', () => {
      const input = JSON.parse(body); requests++;
      assert.ok(!input.tools?.some(tool => tool.function?.name === 'write_file'), 'Preference changes expanded Chat-mode tool access');
      const message = { role: 'assistant', content: `fixture answer ${requests}` };
      if (!input.stream) { response.setHeader('Content-Type','application/json'); response.end(JSON.stringify({ id: 'fixture', object: 'chat.completion', model: 'fixture-chat', choices: [{ index: 0, message, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } })); return; }
      response.setHeader('Content-Type','text/event-stream');
      response.write(`data: ${JSON.stringify({ id: 'fixture', object: 'chat.completion.chunk', model: 'fixture-chat', choices: [{ index: 0, delta: message, finish_reason: null }] })}\n\n`);
      setTimeout(() => response.end(`data: ${JSON.stringify({ id: 'fixture', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`), 30);
    });
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const evaluate = code => win.webContents.executeJavaScript(code);
  const endpoint = `http://127.0.0.1:${server.address().port}/v1`;
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['fixture-chat','fixture-large','fixture-unknown'],modelContextWindows:{'fixture-chat':8192,'fixture-large':65536},revision:s.revision,makeDefault:true});return true;})()`);
  const switchModel = async model => evaluate(`(async()=>{const s=await window.agentApi.getSettings();const p=s.providers.find(p=>p.id==='compatible');await window.agentApi.saveProvider({...p,model:${JSON.stringify(model)},revision:s.revision});return window.agentApi.getState();})()`);
  assert.equal((await evaluate('window.agentApi.getState()')).contextUsage.total,8192);
  const large = await switchModel('fixture-large');
  assert.equal(large.contextUsage.total,65536);
  assert.equal(large.contextUsage.contextWindowSource,'provider');
  assert.equal((await switchModel('fixture-unknown')).contextUsage.contextWindowSource,'fallback');
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,contextWindow:32000,revision:s.revision});return true;})()`);
  const overridden = await evaluate('window.agentApi.getState()');
  assert.equal(overridden.contextUsage.total,32000);
  assert.equal(overridden.contextUsage.contextWindowSource,'override');
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,contextWindow:null,revision:s.revision});return true;})()`);
  await switchModel('fixture-chat');
  const preferences = async enabled => evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,stream:${enabled},showTokenUsage:${enabled},persistHistory:${enabled},verbose:${enabled},revision:s.revision});return true;})()`);
  await preferences(false);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="Token usage"]')`), false);
  await evaluate(`(()=>{window.__tokens=0;window.agentApi.onStreamToken(()=>window.__tokens++);return true;})()`);
  state = await evaluate(`window.agentApi.sendMessage('private first message')`);
  assert.equal(await evaluate('window.__tokens'), 0);
  assert.ok(state.messages.some(message => message.role === 'user' && message.content.includes('private first message')));
  assert.ok(state.messages.some(message => message.role === 'assistant' && message.content.includes('fixture answer')));
  assert.equal(state.messages.find(message => message.role === 'assistant').model,'compatible:fixture-chat');
  const switched = await switchModel('fixture-large');
  assert.equal(switched.contextUsage.total,65536);
  assert.equal(switched.messages.length,state.messages.length,'Model switching cleared conversation');
  assert.equal(switched.messages.find(message => message.role === 'assistant').model,'compatible:fixture-chat','Model switching relabelled an earlier reply');
  assert.ok(Math.abs(switched.contextUsage.percent - Math.min(100,switched.contextUsage.used / 65536 * 100)) < 0.001);
  await switchModel('fixture-chat');
  const { SessionStore } = await core('services/session/sessionStore.js');
  const sessions = new SessionStore(join(process.env.FLEXCREW_HOME,'desktop/app'));
  assert.ok(!sessions.load(state.sessionName)?.length, 'History-off wrote a chat transcript');
  const { getProjectStoreDir } = await core('paths/flexcrewPaths.js');
  const project = getProjectStoreDir(state.projectRoot);
  assert.equal(existsSync(join(project,'langgraph/checkpoints.json')),false);
  assert.equal(existsSync(join(project,'runtime-diagnostics.jsonl')),false);
  await preferences(true);
  await evaluate(`window.agentApi.newSession('chat')`);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="Token usage"]')`),true);
  assert.ok(await evaluate(`document.querySelector('[aria-label="Token usage"]').title.includes('compatible:fixture-chat')`));
  assert.ok(await evaluate(`document.querySelector('[aria-label="Token usage"]').title.includes('Provider-reported')`));
  state = await evaluate(`window.agentApi.sendMessage('second message with diagnostics')`);
  assert.ok(await evaluate('window.__tokens') > 0, 'Stream-on did not publish tokens');
  const saved = sessions.load(state.sessionName);
  assert.equal(saved.find(message => message.getType()==='ai').additional_kwargs.flexcrew_model,'compatible:fixture-chat','Saved reply lost its model');
  assert.equal(state.messages.find(message => message.role==='assistant').model,'compatible:fixture-chat','Streamed reply lost its model');
  assert.ok(await evaluate(`!!document.querySelector('[aria-label="Reply model"][title="compatible:fixture-chat"]')`));
  assert.ok(saved?.some(message => String(message.content).includes('second message with diagnostics')));
  assert.ok(!saved?.some(message => String(message.content).includes('private first message')), 'Enabling history saved earlier private messages');
  assert.equal(existsSync(join(project,'langgraph/checkpoints.json')),true);
  const diagnostic = readFileSync(join(project,'runtime-diagnostics.jsonl'),'utf8');
  assert.ok(diagnostic.includes('model:complete')); assert.ok(!diagnostic.includes('second message with diagnostics')); assert.ok(!diagnostic.includes('fixture answer')); assert.ok(!diagnostic.includes('local-fixture-key'));
  assert.equal(requests,2);
  console.log('General controls verified against real model turns: model-specific context windows, switches retaining history, overrides/fallbacks, streaming, token visibility, disk history/checkpoints and opt-in metadata diagnostics.');
  server.closeAllConnections(); app.exit(0);
  }
} catch (error) { console.error(error.message); server?.closeAllConnections(); app.exit(1); }
