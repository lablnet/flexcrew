/**
 * Code-workspace features in the real desktop app, against a local OpenAI-compatible fixture
 * (no cloud calls, no real credentials, a throwaway FLEXCREW_HOME).
 * Each feature of docs/desktop-parity-plan.md adds its checks here as it ships.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'code-workspace-'));
  const entry = join(home, 'entry.cjs');
  writeFileSync(entry, `const {app}=require('electron');app.setPath('userData',${JSON.stringify(join(home, 'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(error=>{console.error(error);app.exit(1);});`);
  const env = { ...process.env, FLEXCREW_HOME: home };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(binary, [entry], { cwd: desktop, env, stdio: 'inherit', timeout: 120000 });
  rmSync(home, { recursive: true, force: true });
  if (result.status !== 0) {
    console.error(result.error ?? `Code workspace test failed (${result.signal ?? result.status})`);
    process.exit(1);
  }
  process.exit(0);
}

const { app, BrowserWindow, dialog } = await import('electron');
const core = filename => import(pathToFileURL(resolve(desktop, '../../packages/core/dist', filename)).href);
const home = process.env.FLEXCREW_HOME;
const project = realpathSync(mkdtempSync(join(home, 'project-')));
mkdirSync(join(project, 'src'));
writeFileSync(join(project, 'src', 'hello.txt'), 'hello\n');

const { SettingsStore } = await core('services/settings/store.js');
const store = new SettingsStore();
const settings = store.read();
store.save({ ...settings, preferences: { ...settings.preferences, defaultMode: 'build' } }, settings.revision);

// Native dialogs cannot be clicked in a test: record them and answer from a queue.
const dialogs = [];
let nextAnswer = 0;
dialog.showMessageBox = async (...args) => {
  const options = args.at(-1);
  dialogs.push(options);
  return { response: nextAnswer, checkboxChecked: false };
};

/** The assistant's reply for the next request; the fixture never calls a tool. */
let reply = 'ok';
const server = createServer((request, response) => {
  if (request.method === 'GET') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ data: [{ id: 'fixture-chat' }] }));
    return;
  }
  let body = '';
  request.on('data', chunk => { body += chunk; });
  request.on('end', () => {
    const input = JSON.parse(body);
    const message = { role: 'assistant', content: reply };
    if (!input.stream) {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ id: 'fixture', object: 'chat.completion', model: 'fixture-chat', choices: [{ index: 0, message, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } }));
      return;
    }
    response.setHeader('Content-Type', 'text/event-stream');
    response.write(`data: ${JSON.stringify({ id: 'fixture', object: 'chat.completion.chunk', model: 'fixture-chat', choices: [{ index: 0, delta: message, finish_reason: null }] })}\n\n`);
    response.end(`data: ${JSON.stringify({ id: 'fixture', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
});

const sleep = ms => new Promise(done => setTimeout(done, ms));
let win;
const consoleLines = [];
const evaluate = code => win.webContents.executeJavaScript(code);
const waitFor = async (predicate, failure, timeout = 8000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(40);
  }
  assert.fail(failure);
};
const step = name => console.log(`  ✓ ${name}`);
/** With FLEXCREW_TEST_SHOTS=<folder>, saves a screenshot per feature for a visual check. */
const shot = async name => {
  const folder = process.env.FLEXCREW_TEST_SHOTS;
  if (!folder) return;
  // An occluded window stops painting, so a capture would show an old frame.
  win.showInactive();
  win.webContents.invalidate();
  await sleep(400);
  writeFileSync(join(folder, `${name}.png`), (await win.webContents.capturePage()).toPNG());
};

try {
  await import(pathToFileURL(resolve(desktop, 'out/main/index.js')).href);
  let state;
  await waitFor(async () => {
    const found = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('index.html'));
    if (found && found !== win) found.webContents.on('console-message', event => { if (event.level === 'error') consoleLines.push(event.message); });
    win = found;
    if (!win || win.webContents.isLoading()) return false;
    state = await evaluate('window.agentApi?.getState()');
    return !!state;
  }, 'Desktop agent did not initialize', 20000).catch(async error => {
    // Say why: a blank window, a renderer error and a failed init look the same from outside.
    const windows = BrowserWindow.getAllWindows().map(window => window.webContents.getURL());
    const detail = win ? await evaluate(`window.agentApi ? window.agentApi.init().then(() => 'init ok', e => 'init failed: ' + e.message) : 'no agentApi'`).catch(e => `evaluate failed: ${e.message}`) : 'no window';
    const page = win ? await evaluate(`document.body.innerText.slice(0, 600)`).catch(() => '') : '';
    console.error('windows:', windows, '\ndetail:', detail, '\npage:', page, '\nconsole:', consoleLines.slice(-15));
    throw error;
  });
  assert.equal(state.agentMode, 'build');

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const endpoint = `http://127.0.0.1:${server.address().port}/v1`;
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['fixture-chat'],revision:s.revision,makeDefault:true});return true;})()`);

  // A fresh home shows the first-run setup over the app; leave it as a user would.
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Skip setup')?.click()`);
  await sleep(200);

  // ---- Deep links ---------------------------------------------------------------------------
  const openLink = async url => {
    app.emit('open-url', { preventDefault() {} }, url);
    await sleep(150);
  };
  const firstChat = (await evaluate('window.agentApi.getState()')).sessionName;

  nextAnswer = 1; // Cancel
  await openLink(`flexcrew://code/new?folder=${encodeURIComponent(project)}&q=${encodeURIComponent('Fix the login bug')}`);
  assert.equal(dialogs.length, 1, 'A folder link must ask before changing the workspace');
  assert.ok(dialogs[0].detail.includes(project), 'The confirmation must show the folder');
  state = await evaluate('window.agentApi.getState()');
  assert.equal(state.sessionName, firstChat, 'Declining the folder must change nothing');
  assert.notEqual(state.codeWorkspaceFolder, project);
  step('deep link: declined folder changes nothing');

  nextAnswer = 0; // Open folder
  await openLink(`flexcrew://code/new?folder=${encodeURIComponent(project)}&q=${encodeURIComponent('Fix the login bug')}`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).codeWorkspaceFolder === project, 'The confirmed folder did not become the workspace');
  state = await evaluate('window.agentApi.getState()');
  assert.notEqual(state.sessionName, firstChat, 'A new chat must open');
  assert.equal(state.messages.length, 0, 'A deep link must never send the prompt');
  await waitFor(() => evaluate(`document.querySelector('textarea:not([disabled])')?.value === 'Fix the login bug'`), 'The prompt was not pre-filled');
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, 0);
  step('deep link: confirmed folder opens a new Code chat with the prompt pre-filled, not sent');
  const codeChat = state.sessionName;

  const before = dialogs.length;
  await openLink('flexcrew://code/new?send=1');
  await openLink('flexcrew://settings/delete-everything');
  await openLink(`flexcrew://code/new?folder=${encodeURIComponent(join(project, 'missing'))}`);
  await openLink('flexcrew://chat/code-does-not-exist');
  assert.equal(dialogs.length, before + 4, 'Each refused link must be explained');
  assert.ok(dialogs.slice(before).every(d => d.message === 'Link not opened'));
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, codeChat, 'Refused links must change nothing');
  step('deep link: unknown routes, extra parameters, missing folders and unknown chats are refused');

  // ---- Run and Copy on command blocks ---------------------------------------------------------
  reply = 'Run the tests:\n\n```bash\necho flexcrew-run-ok && pwd\n```\n\nand this is two lines:\n\n```bash\ncd src\nls\n```\n\n```ts\nconst x = 1;\n```\n';
  state = await evaluate(`window.agentApi.sendMessage('how do I run it?').then(r => r.state ?? r)`);
  await waitFor(() => evaluate(`document.querySelectorAll('button[aria-label="Copy code"]').length === 3`), 'Every code block must offer Copy');
  assert.equal(await evaluate(`document.querySelectorAll('button[aria-label="Run command in terminal"]').length`), 1, 'Only the single-line shell block may offer Run');
  assert.equal(await evaluate(`!!document.querySelector('section[aria-label="Terminal"]')`), false, 'Nothing runs before the user clicks');
  assert.deepEqual((await evaluate('window.agentApi.terminalSnapshot()')).tabs, []);
  step('command blocks: Copy on all, Run only on the single-line shell block, nothing runs by itself');

  await evaluate(`document.querySelector('button[aria-label="Run command in terminal"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"]')`), 'Run did not open the terminal');
  await waitFor(() => evaluate(`document.querySelector('section[aria-label="Terminal"] pre').textContent.includes('flexcrew-run-ok')`), 'The command output did not appear');
  await waitFor(async () => (await evaluate('window.agentApi.terminalSnapshot()')).tabs[0]?.exitCode === 0, 'The command did not finish');
  await waitFor(() => evaluate(`document.querySelector('section[aria-label="Terminal"] pre').textContent.includes(${JSON.stringify(project)})`), 'The command must run in the chat folder');
  const shown = await evaluate(`document.querySelector('section[aria-label="Terminal"] pre').textContent`);
  assert.ok(shown.includes('$ echo flexcrew-run-ok && pwd'));
  assert.ok(shown.includes('\nflexcrew-run-ok\n'), 'The command output did not appear');
  await shot('run-terminal');
  step('Run: opens the terminal and runs the command in the chat folder');

  // Renderer input is validated in the host.
  for (const bad of [`'a\\nb'`, `''`, `42`, `'x'.repeat(5000)`]) {
    const refused = await evaluate(`window.agentApi.terminalRun(${bad}).then(() => false, () => true)`);
    assert.ok(refused, `terminalRun(${bad}) must be refused`);
  }
  assert.ok(await evaluate(`window.agentApi.terminalStop('no-such-tab').then(() => false, () => true)`));
  step('Run: the host refuses multi-line, empty, non-text and over-long commands');

  // A long-running command can be stopped; typed input reaches it.
  const tab = await evaluate(`window.agentApi.terminalRun('read line; echo "got:$line"; sleep 30')`);
  await evaluate(`window.agentApi.terminalInput(${JSON.stringify(tab.id)}, 'typed\\n')`);
  await waitFor(async () => (await evaluate('window.agentApi.terminalSnapshot()')).output[tab.id]?.includes('got:typed'), 'Typed input did not reach the command');
  await evaluate(`window.agentApi.terminalStop(${JSON.stringify(tab.id)})`);
  await waitFor(async () => (await evaluate('window.agentApi.terminalSnapshot()')).tabs.find(t => t.id === tab.id)?.running === false, 'Stop did not end the command');
  step('Run: typed input reaches the command and Stop ends it');

  // ---- /context card ----------------------------------------------------------------------------
  await evaluate(`window.agentApi.sendMessage('/context')`);
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Context usage"]')`), '/context did not draw a card');
  const card = await evaluate(`document.querySelector('section[aria-label="Context usage"]').innerText`);
  for (const label of ['Context window', 'System prompt', 'Tools', 'Skills', 'Attached files', 'Messages', 'Free', 'tokens used']) {
    assert.ok(card.includes(label), `The context card is missing "${label}"`);
  }
  const usage = (await evaluate('window.agentApi.getState()')).contextUsage;
  assert.ok(usage.total > 0 && card.includes(usage.total.toLocaleString('en-US')), 'The card must show the real context window');
  assert.equal(await evaluate(`document.body.innerText.includes('flexcrew-card')`), false, 'The raw card block must not be shown');
  await evaluate(`document.querySelector('section[aria-label="Context usage"]').scrollIntoView({ block: 'center' })`);
  await shot('context-card');
  step('/context: draws a per-category card with the real window size');

  // The terminal belongs to its chat.
  await evaluate(`window.agentApi.newSession('chat')`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'Chat mode did not open');
  assert.deepEqual((await evaluate('window.agentApi.terminalSnapshot()')).tabs, [], 'Another chat must not see this terminal');
  assert.ok(await evaluate(`window.agentApi.terminalRun('echo no').then(() => false, e => /Code and Cowork/.test(e.message))`), 'Chat mode must not run commands');
  assert.ok(await evaluate(`window.agentApi.terminalStop(${JSON.stringify(tab.id)}).then(() => false, () => true)`), 'A chat must not reach a tab of another chat');
  step('Run: a terminal is visible only to its own chat; Chat mode offers no Run');

  // Deep link back to the code chat.
  await openLink(`flexcrew://chat/${codeChat}`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === codeChat, 'The chat link did not open the chat');
  await waitFor(async () => (await evaluate('window.agentApi.terminalSnapshot()')).tabs.length === 1, 'The chat lost its terminal tab');
  step('deep link: flexcrew://chat/<name> opens that chat, with its terminal intact');

  console.log('Code workspace: all checks passed.');
  server.close();
  app.exit(0);
} catch (error) {
  console.error(error);
  server.close();
  app.exit(1);
}
