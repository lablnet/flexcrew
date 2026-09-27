/**
 * Code-workspace features in the real desktop app, against a local OpenAI-compatible fixture
 * (no cloud calls, no real credentials, a throwaway FLEXCREW_HOME).
 * Each feature of docs/desktop-parity-plan.md adds its checks here as it ships.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, writeFileSync, writeSync, rmSync, mkdirSync, realpathSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { TEXT_FIT_PROBE, formatTextFit } from './lib/textFitProbe.mjs';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The groups of checks, in the order a full run takes them. Each runs alone with
 * `--only <name>[,<name>...]` (or FLEXCREW_TEST_ONLY=<names>), after the groups it needs
 * (`group(name, needs, ...)` below). `--list` prints the names; no selection runs everything.
 */
const GROUP_NAMES = ['deep-links', 'terminal', 'context', 'plan-modes', 'auto-mode', 'spending', 'file-pane', 'changes-pane', 'code-review', 'screenshots', 'parallel', 'parallel-modes', 'suggestions', 'worktree', 'pull-request', 'other-chats', 'preview', 'test-results', 'terminal-isolation', 'new-chat', 'race', 'timeline', 'side-chat', 'dock', 'tasks', 'tests-pane', 'design-compare', 'remote', 'remote-chat', 'skill-recorder', 'crew', 'voice-tasks', 'pop-out', 'chat-window', 'cowork-chats', 'schedules', 'layout', 'text-fit'];
function selectedGroups() {
  const args = process.argv.slice(2);
  const index = args.findIndex(arg => arg === '--only' || arg.startsWith('--only='));
  const fromArgs = index === -1 ? undefined : args[index].includes('=') ? args[index].split('=')[1] : args[index + 1];
  const raw = fromArgs ?? process.env.FLEXCREW_TEST_ONLY ?? '';
  if (args.includes('--list')) { console.log(GROUP_NAMES.join('\n')); process.exit(0); }
  if (index !== -1 && !fromArgs) { console.error(`--only needs a name. Groups: ${GROUP_NAMES.join(', ')}`); process.exit(2); }
  const wanted = raw.split(',').map(name => name.trim()).filter(Boolean);
  const unknown = wanted.filter(name => !GROUP_NAMES.includes(name));
  if (unknown.length) { console.error(`Unknown group: ${unknown.join(', ')}\nGroups: ${GROUP_NAMES.join(', ')}`); process.exit(2); }
  return wanted.length ? GROUP_NAMES.filter(name => wanted.includes(name)) : GROUP_NAMES;
}
const SELECTED = selectedGroups();
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'code-workspace-'));
  const entry = join(home, 'entry.cjs');
  // A window that is behind others is throttled by Chromium (no repaint, slow timers), which
  // would make what is on screen depend on where the test window happens to be.
  const steady = ['disable-renderer-backgrounding', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows'];
  writeFileSync(entry, `const {app}=require('electron');${JSON.stringify(steady)}.forEach(s=>app.commandLine.appendSwitch(s));app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');app.setPath('userData',${JSON.stringify(join(home, 'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(error=>{console.error(error);app.exit(1);});`);
  const env = { ...process.env, FLEXCREW_HOME: home, FLEXCREW_TEST_ONLY: SELECTED.join(',') };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(binary, [entry], { cwd: desktop, env, stdio: 'inherit', timeout: 900000 });
  rmSync(home, { recursive: true, force: true });
  // Electron exits cleanly (status 0) when the timeout stops it, so a timeout is checked first.
  if (result.error || result.status !== 0) {
    console.error(result.error ?? `Code workspace test failed (${result.signal ?? result.status})`);
    process.exit(1);
  }
  process.exit(0);
}

const { app, ipcMain, BrowserWindow, dialog, desktopCapturer, nativeImage, systemPreferences, clipboard } = await import('electron');
const core = filename => import(pathToFileURL(resolve(desktop, '../../packages/core/dist', filename)).href);
const home = process.env.FLEXCREW_HOME;
const project = realpathSync(mkdtempSync(join(home, 'project-')));
mkdirSync(join(project, 'src'));
writeFileSync(join(project, 'src', 'hello.txt'), 'hello\n');
// The workspace reads .gitignore when the chat opens, so the ignored file exists from the start.
writeFileSync(join(project, '.gitignore'), 'secret.env\n');
writeFileSync(join(project, 'secret.env'), 'KEY=1');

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

/**
 * What the model fixture answers. `reply` is the default text. `script` holds scripted steps for
 * the next requests, in order: a string is a text reply, `{ tool, args }` is one tool call.
 */
let reply = 'ok';
let script = [];
/** Scripted answers for requests without tools (side questions such as a review), in order. */
const sideReplies = [];
/** The fixture's answer to a prompt-suggestion request; NONE means no suggestion. */
let suggestionReply = 'NONE';
let callSeq = 0;
/** Tool results the fixture was sent, so tests can check what the agent was told. */
const toolResults = [];
/** The model named by each request, so tests can check which model a chat used. */
const requestModels = [];
/** The last user message of each request, so tests can check what a triggered run was told. */
const userPrompts = [];
const server = createServer((request, response) => {
  if (request.method === 'GET') {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ data: [{ id: 'fixture-chat' }] }));
    return;
  }
  let body = '';
  request.on('data', chunk => { body += chunk; });
  request.on('end', async () => {
    const input = JSON.parse(body);
    const last = input.messages?.at(-1);
    requestModels.push(input.model);
    const lastUser = input.messages?.filter(message => message.role === 'user').at(-1);
    if (lastUser) userPrompts.push(typeof lastUser.content === 'string' ? lastUser.content : JSON.stringify(lastUser.content));
    if (last?.role === 'tool') toolResults.push(typeof last.content === 'string' ? last.content : JSON.stringify(last.content));
    // Side requests (chat titles, summaries) carry no tools and must not use up scripted steps.
    // "What will the user ask next?" has its own answer, so it never uses up another scripted reply.
    const lastText = typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content ?? '');
    if (lastText.includes('Predict the single most likely next message')) return respond(input, response, suggestionReply);
    const next = script.length && input.tools?.length ? script.shift() : !input.tools?.length && sideReplies.length ? sideReplies.shift() : reply;
    // A held reply keeps its chat "working" until the test releases it.
    if (typeof next === 'object' && next.hold) {
      await new Promise(release => { releaseHeld = release; });
      return respond(input, response, next.hold);
    }
    return respond(input, response, next);
  });
});

/** Releases the reply the fixture is holding, if any. */
let releaseHeld = () => {};

function respond(input, response, next) {
  {
    const message = typeof next === 'string'
      ? { role: 'assistant', content: next }
      : { role: 'assistant', content: '', tool_calls: [{ index: 0, id: `call_${++callSeq}`, type: 'function', function: { name: next.tool, arguments: JSON.stringify(next.args) } }] };
    const finish = message.tool_calls ? 'tool_calls' : 'stop';
    // A response id becomes the message id; reusing one would replace an earlier reply in the chat.
    const responseId = `fixture-${++callSeq}`;
    if (!input.stream) {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ id: responseId, object: 'chat.completion', model: 'fixture-chat', choices: [{ index: 0, message, finish_reason: finish }], usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 } }));
      return;
    }
    response.setHeader('Content-Type', 'text/event-stream');
    const chunk = delta => response.write(`data: ${JSON.stringify({ id: responseId, object: 'chat.completion.chunk', model: 'fixture-chat', choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
    if (message.tool_calls) {
      // As real servers stream a tool call: the name first, then the arguments in pieces.
      const call = message.tool_calls[0];
      chunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: call.id, type: 'function', function: { name: call.function.name, arguments: '' } }] });
      const text = call.function.arguments;
      const half = Math.ceil(text.length / 2);
      for (const piece of [text.slice(0, half), text.slice(half)]) chunk({ tool_calls: [{ index: 0, function: { arguments: piece } }] });
    } else {
      chunk(message);
    }
    response.end(`data: ${JSON.stringify({ id: responseId, object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`);
  }
}

const sleep = ms => new Promise(done => setTimeout(done, ms));
/** Image pixels per screen point for a capture of `display` (captures are capped at 3840 px). */
const captureScale = display => Math.min(display.scaleFactor, 3840 / Math.max(display.size.width, display.size.height));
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
// Written synchronously: the app exits right after the last check and buffered output would be lost.
const say = line => writeSync(1, `${line}\n`);
const step = name => say(`  ✓ ${name}`);
/**
 * End the app the way quitting does: `app.exit` alone skips `before-quit`, which is where shells
 * and launched apps are shut down, and leaving a live pty to process teardown can abort.
 */
const leave = async code => {
  if (process.env.FLEXCREW_TEST_TEXT_FIT) writeFileSync(process.env.FLEXCREW_TEST_TEXT_FIT, JSON.stringify(Object.fromEntries(textFitSeen), null, 2));
  server.close();
  app.emit('before-quit', { preventDefault() {} });
  await sleep(300);
  app.exit(code);
};
/** Call a host API from the app window; `refused` returns the error message, or null when it worked. */
const api = (method, ...args) => evaluate(`window.agentApi.${method}(...${JSON.stringify(args)})`);
const refused = (method, ...args) => evaluate(`window.agentApi.${method}(...${JSON.stringify(args)}).then(() => null, e => e.message)`);
/** Text that does not fit on the current screen (`lib/textFitProbe.mjs`). */
const textFit = () => win.webContents.executeJavaScript(TEXT_FIT_PROBE);
/** With FLEXCREW_TEST_TEXT_FIT=<file>, every screen a check takes a picture of is also probed, and the findings are written there. */
const textFitSeen = new Map();
/** With FLEXCREW_TEST_SHOTS=<folder>, saves a screenshot per feature for a visual check. */
const shot = async name => {
  if (process.env.FLEXCREW_TEST_TEXT_FIT) {
    const findings = await textFit().catch(() => []);
    if (findings.length) textFitSeen.set(name, findings);
  }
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

  await evaluate(`(() => { window.__errors = []; window.agentApi.onError(e => window.__errors.push(e.message)); return true; })()`);
  // A fresh home shows the first-run setup over the app; leave it as a user would.
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Skip setup')?.click()`);
  await sleep(200);

  // ---- Shared state and helpers ------------------------------------------------------------------
  // Chats and folders that several groups use. A group that needs one asks for the group that makes it
  // (see `group(name, needs, ...)` below), so a group can run alone.
  let codeChat, chatA, chatB, worktreeChat, worktreeDir, repoProject, keptChat, otherChat, forked, sourceDir, previewRoot, changed, shellTab;
  const planned = join(project, 'planned.txt');
  const hello = join(project, 'src', 'hello.txt');
  const openLink = async url => {
    app.emit('open-url', { preventDefault() {} }, url);
    await sleep(150);
  };
  const clickButton = text => evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) return false; b.click(); return true; })()`);
  const modeOf = async () => (await evaluate('window.agentApi.getState()')).permissionMode;
  const idle = () => waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
  const setLimits = limits => evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,...${JSON.stringify(limits)},revision:s.revision});return true;})()`);
  const activity = () => evaluate('window.agentApi.getSessionActivity()');
  const openChat = async name => { await evaluate(`window.agentApi.switchSession(${JSON.stringify(name)})`); };
  const setComposer = value => evaluate(`(() => { const box = document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, ${JSON.stringify(value)}); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const composer = () => evaluate(`(() => { const box = document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])'); return { value: box.value, placeholder: box.placeholder }; })()`);
  const gitRun = (cwd, ...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
    assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
    return result.stdout.trim();
  };
  const toggleSelector = 'button[role="switch"][aria-label="Worktree"]';
  /** Where the dock layout of the Code chat `keptChat` is remembered. */
  const dockKey = () => `flexcrew.dock.v1.${keptChat}`;
  const dockExists = () => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"]')`);
  const docked = label => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="${label}"][data-docked="true"]')`);
  const setDock = panes => evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ${JSON.stringify(panes)}, active: ${JSON.stringify(panes[0])} } }))`);

  // ---- Groups ---------------------------------------------------------------------------------------
  const registry = new Map();
  const finished = new Set();
  /** A group is a set of checks that can run alone: `needs` names the groups that leave behind what it uses. */
  const group = (name, needs, body) => {
    assert.ok(GROUP_NAMES.includes(name), `Unknown group ${name}`);
    registry.set(name, { needs, body });
  };
  const runGroup = async (name, asSetup = false) => {
    if (finished.has(name)) return;
    finished.add(name);
    const { needs, body } = registry.get(name);
    for (const need of needs) await runGroup(need, true);
    const started = Date.now();
    say(`${asSetup ? '  (setup) ' : ''}${name}`);
    await body();
    say(`  … ${name} took ${((Date.now() - started) / 1000).toFixed(1)}s`);
  };

  group('deep-links', [], async () => {
  // ---- Deep links ---------------------------------------------------------------------------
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
    codeChat = state.sessionName;

    const before = dialogs.length;
    await openLink('flexcrew://code/new?send=1');
    await openLink('flexcrew://settings/delete-everything');
    await openLink(`flexcrew://code/new?folder=${encodeURIComponent(join(project, 'missing'))}`);
    await openLink('flexcrew://chat/code-does-not-exist');
    assert.equal(dialogs.length, before + 4, 'Each refused link must be explained');
    assert.ok(dialogs.slice(before).every(d => d.message === 'Link not opened'));
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, codeChat, 'Refused links must change nothing');
    step('deep link: unknown routes, extra parameters, missing folders and unknown chats are refused');

  });

  group('terminal', ['deep-links'], async () => {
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
    // Code chats get a real terminal (a pty shown with xterm): the command is typed into its shell.
    const shellOutput = async () => { const snap = await evaluate('window.agentApi.terminalSnapshot()'); return snap.tabs[0] ? snap.output[snap.tabs[0].id] ?? '' : ''; };
    await waitFor(async () => (await shellOutput()).includes('\r\nflexcrew-run-ok\r\n'), 'The command output did not appear');
    await waitFor(async () => (await shellOutput()).includes(project), 'The command must run in the chat folder');
    const firstTab = (await evaluate('window.agentApi.terminalSnapshot()')).tabs[0];
    assert.equal(firstTab.interactive, true, 'A Code chat must get an interactive shell');
    assert.equal(firstTab.running, true, 'The shell stays open after the command');
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"] [data-terminal-tab] .xterm')`), 'The terminal view did not render');
    await waitFor(() => evaluate(`document.querySelector('section[aria-label="Terminal"] .xterm-rows')?.textContent.includes('flexcrew-run-ok')`), 'The terminal view must show the output');
    await shot('run-terminal');
    step('Run: opens the terminal and runs the command in the chat folder');

    // Renderer input is validated in the host.
    for (const bad of [`'a\\nb'`, `''`, `42`, `'x'.repeat(5000)`]) {
      const refused = await evaluate(`window.agentApi.terminalRun(${bad}).then(() => false, () => true)`);
      assert.ok(refused, `terminalRun(${bad}) must be refused`);
    }
    assert.ok(await evaluate(`window.agentApi.terminalStop('no-such-tab').then(() => false, () => true)`));
    step('Run: the host refuses multi-line, empty, non-text and over-long commands');

    // Typed input reaches the running command, Stop is Ctrl+C, and the shell survives it.
    const tab = await evaluate(`window.agentApi.terminalRun('read line; echo "got:$line"; sleep 30')`);
    shellTab = tab;
    assert.equal(tab.id, firstTab.id, 'Run reuses the chat\'s shell');
    await sleep(300);
    await evaluate(`window.agentApi.terminalInput(${JSON.stringify(tab.id)}, 'typed\\r')`);
    await waitFor(async () => (await shellOutput()).includes('got:typed'), 'Typed input did not reach the command');
    await evaluate(`window.agentApi.terminalStop(${JSON.stringify(tab.id)})`);
    await evaluate(`window.agentApi.terminalRun('echo after-stop-$((6*7))')`);
    await waitFor(async () => (await shellOutput()).includes('after-stop-42'), 'Stop must interrupt the command and keep the shell', 12000);
    // A real terminal: the program sees a tty and the size the view reported.
    await evaluate(`window.agentApi.terminalRun('test -t 0 && echo tty-yes-$((6*7)); echo cols=$(tput cols)-$((6*7))')`);
    await waitFor(async () => /cols=\d+-42/.test(await shellOutput()), 'The shell did not answer');
    assert.ok((await shellOutput()).includes('tty-yes-42'), 'Programs must see a terminal');
    const reported = Number(/cols=(\d+)-42/.exec(await shellOutput())[1]);
    const shownCols = await evaluate(`Math.max(...Array.from(document.querySelectorAll('section[aria-label="Terminal"] .xterm-rows > div')).map(row => row.textContent.length), 0)`);
    assert.ok(reported >= 20 && reported <= 500 && reported !== 100, `The shell must be told the size of the view (got ${reported}, view rows up to ${shownCols})`);
    // A second tab, and the per-chat limit.
    const second = await api('terminalOpen');
    assert.notEqual(second.id, tab.id);
    await api('terminalOpen'); await api('terminalOpen');
    assert.match(await refused('terminalOpen'), /Close one first/);
    for (const extra of (await api('terminalSnapshot')).tabs.filter(t => t.id !== tab.id)) await api('terminalCloseTab', extra.id);
    assert.equal((await api('terminalSnapshot')).tabs.length, 1);
    assert.match(await refused('terminalResize', tab.id, 0, 10), /Invalid terminal size/);
    step('Run: a real terminal with typed input, Ctrl+C, a tty, the view\'s size, extra tabs and a tab limit');

  });

  group('context', ['deep-links'], async () => {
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

  });

  group('plan-modes', ['deep-links'], async () => {
  // ---- Plan and Accept-edits modes --------------------------------------------------------------
    // (planned: see the shared paths above)

    // The composer menu offers the four modes.
    await evaluate(`document.querySelector('button[title="Ask before acting"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('[role="menu"][aria-label="Permission mode"]')`), 'The mode menu did not open');
    const menu = await evaluate(`document.querySelector('[role="menu"][aria-label="Permission mode"]').innerText`);
    for (const title of ['Ask before acting', 'Accept edits', 'Plan first', 'Act without asking']) assert.ok(menu.includes(title), `Mode menu is missing "${title}"`);
    await clickButton('Plan first');
    await waitFor(async () => (await modeOf()) === 'plan', 'Choosing Plan first did not switch the mode');
    await shot('plan-mode');
    step('modes: the composer menu lists Ask, Accept edits, Plan and Act; choosing Plan switches the chat');

    // In Plan mode a write is blocked without asking; the plan is shown; "Keep planning" changes nothing.
    toolResults.length = 0;
    script = [
      { tool: 'write_file', args: { path: 'planned.txt', content: 'too early' } },
      { tool: 'present_plan', args: { plan: '## Plan\n\n1. Create `planned.txt`\n2. Check it' } },
      'I will wait for your decision.',
    ];
    void evaluate(`window.agentApi.sendMessage('add the file')`);
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Details"]')`), 'The plan was not shown for approval');
    assert.ok(toolResults.some(r => r.includes('Plan mode is on')), 'The agent must be told why the write was blocked');
    assert.equal(existsSync(planned), false, 'Plan mode must not write files');
    // The plan question is part of the conversation, like a message, not a popup over it.
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'The plan must not open a dialog');
    const card = await evaluate(`document.querySelector('main [data-testid="inline-question"]').innerText`);
    assert.ok(card.includes('Create planned.txt') && card.includes('Approve this plan?'), 'The chat must show the plan and the question');
    await shot('plan-approval');
    await clickButton('Keep planning');
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end after Keep planning');
    assert.equal(await modeOf(), 'plan', 'Keep planning must stay in Plan mode');
    assert.ok(toolResults.some(r => r.includes('[PLAN NOT APPROVED]')));
    assert.equal(existsSync(planned), false);
    step('Plan mode: a write is blocked without a prompt, the plan is shown, and Keep planning changes nothing');

    // Approving switches to Accept edits and the same write then goes through without a prompt.
    toolResults.length = 0;
    script = [
      { tool: 'present_plan', args: { plan: '## Plan\n\n1. Create `planned.txt`' } },
      { tool: 'write_file', args: { path: 'planned.txt', content: 'written after approval' } },
      'Done.',
    ];
    void evaluate(`window.agentApi.sendMessage('ok go')`);
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Details"]')`), 'The plan was not shown again');
    await clickButton('Approve, and accept file edits');
    await waitFor(() => existsSync(planned), 'The approved plan did not write the file');
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
    assert.equal(readFileSync(planned, 'utf8'), 'written after approval');
    assert.equal(await modeOf(), 'accept-edits', 'Approving must leave Plan mode');
    assert.ok(toolResults.some(r => r.includes('[PLAN APPROVED]')));
    assert.equal(await evaluate(`!!document.querySelector('button[title="Accept edits"]')`), true, 'The composer must show the new mode');
    step('Plan mode: approving switches to Accept edits and the edit is applied without another prompt');

    // Accept edits still asks before a command.
    script = [{ tool: 'run_shell', args: { command: 'echo should-ask' } }, 'Stopped.'];
    void evaluate(`window.agentApi.sendMessage('run it')`);
    await waitFor(() => evaluate(`document.body.innerText.includes('should-ask')`), 'Accept edits must still ask before a command');
    await clickButton('Deny');
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end after Deny');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    assert.equal(await evaluate(`window.agentApi.setPermissionMode('root').then(s => s.permissionMode)`), 'ask', 'An unknown mode must fall back to Ask');
    step('Accept edits: commands still ask; an unknown mode from the renderer becomes Ask');

  });

  group('auto-mode', ['deep-links'], async () => {
  // ---- Auto mode ----------------------------------------------------------------------------------
    await evaluate(`window.agentApi.setPermissionMode('auto')`);
    assert.equal(await modeOf(), 'auto');
    // A read-only command runs without a prompt (decided by rule, no model call).
    toolResults.length = 0;
    script = [{ tool: 'run_shell', args: { command: 'ls' } }, 'Listed.'];
    await evaluate(`window.agentApi.sendMessage('what is here?')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
    assert.ok(toolResults.some(r => r.includes('src')), 'The read-only command must have run');
    assert.ok(!toolResults.some(r => r.includes('DENIED')), 'A read-only command must not ask');
    // A risky command still asks, whatever the model would say.
    sideReplies.push('ALLOW - sure');
    script = [{ tool: 'run_shell', args: { command: 'npm publish' } }, 'Not published.'];
    void evaluate(`window.agentApi.sendMessage('publish it')`);
    await waitFor(() => evaluate(`document.querySelector('main [data-testid="inline-approval"]')?.innerText.includes('npm publish')`), 'Auto mode must ask before a risky command, in the chat');
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'An approval for the open chat must not be a dialog');
    await clickButton('Deny');
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end after Deny');
    sideReplies.length = 0;
    // An unclear command goes to the safety check; ALLOW lets it run.
    toolResults.length = 0;
    sideReplies.push('ALLOW - creates a folder in the project');
    script = [{ tool: 'run_shell', args: { command: 'mkdir -p auto-made' } }, 'Made it.'];
    await evaluate(`window.agentApi.sendMessage('make the folder')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing, 'The turn did not end');
    assert.equal(existsSync(join(project, 'auto-made')), true, 'A command the safety check allowed must run');
    await evaluate(`window.agentApi.sendMessage('/auto-log')`);
    await waitFor(() => evaluate(`document.body.innerText.includes('Auto mode decisions')`), '/auto-log did not print');
    const autoLog = await evaluate(`document.body.innerText`);
    assert.ok(autoLog.includes('only reads') && autoLog.includes('publishes or signs in to a registry') && autoLog.includes('creates a folder in the project'), 'The log must explain each decision');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    step('Auto mode: read-only commands run, risky ones ask, unclear ones follow the safety check, and /auto-log explains each');

  });

  group('spending', ['deep-links'], async () => {
  // ---- Per-chat state, usage and spending limits ------------------------------------------------

    // The task list lives in the chat's own scope and still reaches the Progress panel.
    script = [{ tool: 'update_todos', args: { todos: [{ content: 'Check scoped todos', status: 'in_progress' }] } }, 'Tracked.'];
    await evaluate(`window.agentApi.sendMessage('track this')`);
    await idle();
    state = await evaluate('window.agentApi.getState()');
    assert.deepEqual(state.todos.map(t => [t.content, t.status]), [['Check scoped todos', 'in_progress']]);
    assert.ok(state.usage.session.tokens > 0, 'The chat must count what its model calls used');
    assert.ok(state.usage.day.tokens >= state.usage.session.tokens, 'Today must include this chat');
    assert.equal(state.budgetPause, null);
    step('per-chat state: todos set by the agent reach the app, and usage is counted per chat and per day');

    // A chat limit pauses the chat before its next model call; nothing is lost.
    // The limit is what the chat has already used, so it is reached now; Resume grants as much again.
    const chatLimit = state.usage.session.tokens;
    await setLimits({ chatTokenLimit: chatLimit });
    toolResults.length = 0;
    script = [{ tool: 'list_files', args: { path: '.' } }, 'Listed after resume.'];
    void evaluate(`window.agentApi.sendMessage('list the files')`);
    await waitFor(() => evaluate(`!!document.querySelector('[role="alert"]')?.innerText.includes('reached its limit')`), 'The pause banner did not appear');
    state = await evaluate('window.agentApi.getState()');
    assert.equal(state.processing, true, 'A paused chat keeps its task; it is not stopped');
    assert.ok(state.budgetPause.message.includes(`limit of ${chatLimit.toLocaleString('en-US')} tokens`), state.budgetPause.message);
    assert.equal(script.length, 2, 'A paused chat must not call the model');
    await shot('budget-pause');
    await sleep(400);
    assert.equal(script.length, 2);
    await clickButton('Resume');
    await idle();
    state = await evaluate('window.agentApi.getState()');
    assert.equal(state.budgetPause, null);
    assert.ok(state.messages.some(m => String(m.content).includes('Listed after resume.')), 'The paused task must finish after Resume');
    assert.equal(await evaluate(`!!Array.from(document.querySelectorAll('[role="alert"]')).find(e => e.innerText.includes('reached its limit'))`), false);
    step('budget: a chat at its limit pauses before the next model call and finishes after Resume');

    // Raise limit doubles the limit in Settings until it is above what was used, and continues.
    await setLimits({ chatTokenLimit: 2 });
    script = ['Answered after raising the limit.'];
    void evaluate(`window.agentApi.sendMessage('one more')`);
    await waitFor(() => evaluate(`!!document.querySelector('[role="alert"]')?.innerText.includes('reached its limit')`), 'The chat must pause again at the new limit');
    const usedBefore = (await evaluate('window.agentApi.getState()')).usage.session.tokens;
    await clickButton('Raise limit');
    await idle();
    const raised = (await evaluate('window.agentApi.getSettings()')).preferences.chatTokenLimit;
    assert.ok(raised > usedBefore && Number.isInteger(Math.log2(raised)), `The limit must be doubled past what was used (${raised} for ${usedBefore} used)`);
    assert.ok((await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Answered after raising the limit.')));
    await setLimits({ chatTokenLimit: null });
    step('budget: Raise limit saves a higher limit in Settings and the chat continues');

  });

  group('file-pane', ['plan-modes'], async () => {
  // ---- Editable file pane ------------------------------------------------------------------------
    // (hello: see the shared paths above)

    let opened = await api('openEditableFile', 'src/hello.txt');
    assert.equal(opened.content, 'hello\n');
    assert.equal(opened.fullPath, hello);
    assert.equal(opened.readOnlyReason, undefined);
    let saved = await api('saveEditableFile', { filePath: opened.fullPath, content: 'hello world\n', baseRevision: opened.revision });
    assert.equal(saved.status, 'saved');
    assert.equal(readFileSync(hello, 'utf8'), 'hello world\n');
    step('file pane: opens a workspace file and saves an edit based on its revision');

    // The file changes on disk (as the agent would change it): the stale save is refused.
    writeFileSync(hello, 'changed by the agent\n');
    const conflict = await api('saveEditableFile', { filePath: opened.fullPath, content: 'mine\n', baseRevision: saved.revision });
    assert.equal(conflict.status, 'conflict');
    assert.equal(conflict.current.content, 'changed by the agent\n');
    assert.equal(readFileSync(hello, 'utf8'), 'changed by the agent\n', 'A conflicting save must write nothing');
    const overridden = await api('saveEditableFile', { filePath: opened.fullPath, content: 'mine\n', baseRevision: saved.revision, override: true });
    assert.equal(overridden.status, 'saved');
    assert.equal(readFileSync(hello, 'utf8'), 'mine\n');
    step('file pane: a save over a file that changed on disk is refused until the user overrides');

    // Scope: nothing outside the chat's folders, FlexCrew settings and ignored files stay view-only.
    const outsideFile = join(home, 'outside.txt');
    writeFileSync(outsideFile, 'outside');
    mkdirSync(join(project, '.flexcrew'), { recursive: true });
    writeFileSync(join(project, '.flexcrew', 'mcp.json'), '{}');
    assert.match(await refused('openEditableFile', outsideFile), /outside/);
    assert.match(await refused('openEditableFile', '../outside.txt'), /outside/);
    assert.match(await refused('saveEditableFile', { filePath: outsideFile, content: 'x', baseRevision: overridden.revision }), /outside/);
    assert.equal(readFileSync(outsideFile, 'utf8'), 'outside');
    const settingsFile = await api('openEditableFile', '.flexcrew/mcp.json');
    assert.match(settingsFile.readOnlyReason, /view-only/);
    assert.match(await refused('saveEditableFile', { filePath: settingsFile.fullPath, content: '{"x":1}', baseRevision: settingsFile.revision }), /view-only/);
    const ignoredFile = await api('openEditableFile', 'secret.env');
    assert.match(ignoredFile.readOnlyReason, /ignored/);
    assert.match(await refused('saveEditableFile', { filePath: ignoredFile.fullPath, content: 'KEY=2', baseRevision: ignoredFile.revision }), /ignored/);
    assert.equal(readFileSync(join(project, 'secret.env'), 'utf8'), 'KEY=1');
    assert.match(await refused('saveEditableFile', { filePath: hello, content: 'x', baseRevision: { mtimeMs: 1, hash: 'nope' } }), /revision/);
    assert.match(await refused('saveEditableFile', null), /Invalid/);
    step('file pane: files outside the chat are refused; settings and ignored files are view-only');

    // Real text input (Monaco reads the browser's edit context, which scripted DOM edits bypass).
    // Another app can take the keyboard while the test runs, so typing is checked and repeated.
    const editorText = () => evaluate(`document.querySelector('.monaco-editor .view-lines')?.textContent ?? ''`);
    const typeInEditor = async text => {
      const marker = text.trim();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        win.show();
        win.focus();
        win.webContents.focus();
        await sleep(150);
        await evaluate(`document.querySelector('.monaco-editor textarea, .monaco-editor .native-edit-context').focus()`);
        await win.webContents.insertText(text);
        await sleep(250);
        if ((await editorText()).replace(/\u00a0/g, ' ').includes(marker)) return;
      }
      assert.fail(`The editor did not receive "${marker}"`);
    };
    // The pane itself: open the file the agent wrote, type, and let auto-save write it.
    await evaluate(`Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Open').at(-1).click()`);
    await waitFor(() => evaluate(`!!document.querySelector('.monaco-editor textarea, .monaco-editor .native-edit-context')`), 'The file pane did not open the editor');
    // The file opens as a full page over the app, like Settings, not as a popup.
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'A file must not open as a dialog');
    assert.ok(await evaluate(`document.querySelector('[role="region"][aria-label="Files"] nav[aria-label="Open files"]').innerText.includes('planned.txt')`), 'The Files page must list the open file');
    await waitFor(() => evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent === 'Saved'`), 'A freshly opened file must show Saved');
    assert.equal(await evaluate(`document.querySelector('[role="region"][aria-label="Files"] input[type="checkbox"]').checked`), true, 'Auto-save must be on by default');
    await typeInEditor('EDITED ');
    await waitFor(() => readFileSync(planned, 'utf8').includes('EDITED '), 'Auto-save did not write the edit', 6000);
    await waitFor(() => evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent === 'Saved'`), 'The pane must return to Saved');
    await shot('file-pane');
    step('file pane: typing in the editor is auto-saved to disk');

    // The agent changes the file while it is open: the next edit shows the conflict bar.
    writeFileSync(planned, 'rewritten by the agent\n');
    await typeInEditor('MORE ');
    await waitFor(() => evaluate(`!!document.querySelector('[role="region"][aria-label="Files"] [role="alert"]')`), 'A conflict must be shown').catch(async error => {
      console.error('file pane status:', await evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent`), '| editor:', JSON.stringify(await editorText()), '| disk:', JSON.stringify(readFileSync(planned, 'utf8')));
      throw error;
    });
    assert.equal(readFileSync(planned, 'utf8'), 'rewritten by the agent\n', 'The conflicting auto-save must write nothing');
    await sleep(1500);
    assert.equal(readFileSync(planned, 'utf8'), 'rewritten by the agent\n', 'Auto-save must stop while a conflict is open');
    await shot('file-pane-conflict');
    await clickButton('Discard');
    await waitFor(() => evaluate(`document.querySelector('[role="region"][aria-label="Files"] [role="status"]')?.textContent === 'Saved'`), 'Discard must take the disk version');
    assert.equal(readFileSync(planned, 'utf8'), 'rewritten by the agent\n');
    // Escape inside the editor belongs to the editor; outside it, it leaves the page.
    await evaluate(`document.querySelector('.monaco-editor textarea, .monaco-editor .native-edit-context').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(200);
    assert.ok(await evaluate(`!!document.querySelector('[role="region"][aria-label="Files"]')`), 'Escape in the editor must not leave the Files page');
    // Outside the editor, Escape leaves the page as it leaves Settings.
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(() => evaluate(`!document.querySelector('[role="region"][aria-label="Files"]')`), 'Escape outside the editor did not leave the Files page');
    // Opened again, Back to app leaves it too; the chat behind it is not reachable while it is open.
    await evaluate(`Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Open').at(-1).click()`);
    await waitFor(() => evaluate(`!!document.querySelector('[role="region"][aria-label="Files"]')`), 'The Files page did not open again');
    assert.equal(await evaluate(`document.activeElement?.getAttribute('aria-label')`), 'Back to app', 'The page takes focus when it opens');
    assert.equal(await evaluate(`!!document.querySelector('[inert] textarea')`), true, 'The app behind the Files page must be inert');
    await evaluate(`document.querySelector('[role="region"][aria-label="Files"] button[aria-label="Back to app"]').click()`);
    await waitFor(() => evaluate(`!document.querySelector('.monaco-editor')`), 'Back to app did not close the Files page');
    step('file pane: a change on disk stops auto-save and offers Override or Discard');

  });

  group('changes-pane', ['plan-modes'], async () => {
  // ---- Changes pane: what the chat changed, line comments, revert -------------------------------
    // This project has no Git, so the changes come from the edit snapshots of this chat.
    changed = await api('getSessionChanges');
    assert.equal(changed.source, 'snapshots');
    const plannedChange = changed.files.find(f => f.path === 'planned.txt');
    assert.ok(plannedChange, 'The file the agent created must be listed');
    assert.equal(plannedChange.status, 'added');
    assert.equal(plannedChange.before, null);
    assert.equal(plannedChange.after, readFileSync(planned, 'utf8'));

    await evaluate(`document.querySelector('button[aria-label="Changes"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Changed files"] button')`), 'The Changes pane did not list files');
    await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Changed files"] button')).find(b => b.title === 'planned.txt').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('.monaco-diff-editor .editor.modified .view-line')`), 'The diff did not render');
    assert.equal(await evaluate(`document.querySelector('textarea[aria-label="Comment"]').disabled`), true, 'A comment needs a selected line first');
    // Copy patch puts every change on the clipboard as one unified diff.
    clipboard.writeText('');
    for (let attempt = 0; attempt < 5 && !clipboard.readText().includes('+++ b/planned.txt'); attempt += 1) {
      // The page may only write the clipboard while it has focus.
      win.show(); win.focus(); win.webContents.focus();
      // A real click carries a user gesture, which the clipboard needs.
      await win.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Copy patch' || b.textContent.trim() === 'Copied').click()`, true);
      await sleep(300);
    }
    assert.ok(clipboard.readText().includes('+++ b/planned.txt'), 'Copy patch did not copy a diff');
    assert.ok(clipboard.readText().includes('--- /dev/null'), 'A new file is a diff from /dev/null');
    // Put the cursor in the changed (right-hand) file, as clicking its first line does. Focus can
    // be taken by another app on a shared desktop, so it is repeated until the pane reacts.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      win.show();
      win.focus();
      win.webContents.focus();
      await evaluate(`(() => { document.activeElement?.blur?.(); document.querySelector('.monaco-diff-editor .editor.modified textarea, .monaco-diff-editor .editor.modified .native-edit-context').focus(); return true; })()`);
      await sleep(300);
      if (await evaluate(`document.querySelector('textarea[aria-label="Comment"]')?.disabled === false`)) break;
    }
    await waitFor(() => evaluate(`document.querySelector('textarea[aria-label="Comment"]')?.disabled === false`), 'Clicking a line did not enable the comment box');
    assert.ok(await evaluate(`document.querySelector('[role="dialog"]').innerText.includes('Comment on planned.txt:1')`), 'The comment must name the file and line');
    // Type the note the way React sees typing.
    await evaluate(`(() => { const box = document.querySelector('textarea[aria-label="Comment"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Please add a heading here.'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await clickButton('Add comment');
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Comments"]')?.innerText.includes('Please add a heading here.')`), 'The comment was not added to the list');
    await shot('changes-pane');
    const messagesBeforeReview = (await evaluate('window.agentApi.getState()')).messages.length;
    script = ['Thanks, I will add a heading.'];
    await clickButton('Send 1 comment');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.length > messagesBeforeReview, 'Sending comments did not send a message');
    await idle();
    state = await evaluate('window.agentApi.getState()');
    const review = state.messages.find(m => m.role === 'user' && String(m.content).includes('Review comment on your changes:'));
    assert.ok(review, 'The comments must arrive as one user message');
    assert.ok(String(review.content).includes('**planned.txt:1**') && String(review.content).includes('Please add a heading here.'));
    assert.ok(String(review.content).includes(readFileSync(planned, 'utf8').split('\n')[0]), 'The message must quote the line');
    assert.ok(state.messages.some(m => String(m.content).includes('Thanks, I will add a heading.')), 'The agent must answer the review');
    assert.equal(await evaluate(`!!document.querySelector('nav[aria-label="Changed files"]')`), false, 'The pane closes after sending');
    step('changes pane: lists what the chat changed, a line comment is sent as one message with file:line and the quoted line');

  });

  group('code-review', ['changes-pane', 'file-pane'], async () => {
  // ---- /code-review: verified findings as a card ------------------------------------------------
    // Two side requests (review, then verification); neither carries tools, so they use `reply`.
    const reviewReplies = ['[{"file":"planned.txt","line":1,"severity":"high","summary":"The heading is missing.","failureScenario":"readers cannot tell what the file is"},{"file":"planned.txt","line":1,"severity":"low","summary":"Refuted idea."}]', '["F1"]'];
    const realReply = reply;
    sideReplies.push(...reviewReplies.splice(0));
    await evaluate(`window.agentApi.sendMessage('/code-review')`);
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Review findings"]')`), '/code-review did not draw a findings card', 15000);
    const findingsCard = await evaluate(`document.querySelector('section[aria-label="Review findings"]').innerText`);
    assert.ok(findingsCard.includes('1 finding') && findingsCard.includes('planned.txt:1') && findingsCard.includes('The heading is missing.'));
    assert.ok(!findingsCard.includes('Refuted idea.'), 'A finding the second pass refuted must not be shown');
    await shot('review-findings');
    // "Show" opens the Changes view on the finding's file.
    await evaluate(`[...document.querySelectorAll('section[aria-label="Review findings"] button')].find(b => b.textContent.trim() === 'Show').click()`);
    await waitFor(() => evaluate(`document.querySelector('nav[aria-label="Changed files"] button[aria-current="true"]')?.title === 'planned.txt'`), 'Show did not open the Changes view on the finding\'s file');
    await evaluate(`document.querySelector('button[aria-label="Close changes"]').click()`);
    await waitFor(() => evaluate(`!document.querySelector('nav[aria-label="Changed files"]')`), 'The Changes view did not close');
    const beforeFix = (await evaluate('window.agentApi.getState()')).messages.length;
    script = ['I added the heading.'];
    await clickButton('Fix this one');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.length > beforeFix, 'Fix this one did not send a message');
    await idle();
    state = await evaluate('window.agentApi.getState()');
    assert.ok(state.messages.some(m => m.role === 'user' && String(m.content).includes('Fix this review finding') && String(m.content).includes('planned.txt:1 (high): The heading is missing.')), 'The fix request must be an ordinary user message naming the finding');
    assert.ok(await evaluate(`document.querySelector('section[aria-label="Review findings"]').innerText.includes('Fix requested')`));
    reply = realReply;
    step('/code-review: shows only verified findings as a card; "Fix this one" sends a normal message naming the finding');

    // Rejecting a change: refused when the file moved on after it was shown, otherwise undone.
    changed = await api('getSessionChanges');
    const shownChange = changed.files.find(f => f.path === 'planned.txt');
    writeFileSync(planned, 'edited after the pane was loaded\n');
    assert.deepEqual(await api('revertSessionFile', shownChange), { status: 'stale' });
    assert.equal(readFileSync(planned, 'utf8'), 'edited after the pane was loaded\n', 'A stale revert must write nothing');
    const fresh = (await api('getSessionChanges')).files.find(f => f.path === 'planned.txt');
    assert.deepEqual(await api('revertSessionFile', fresh), { status: 'reverted' });
    assert.equal(existsSync(planned), false, 'Reverting a file the chat created removes it');
    assert.match(await refused('revertSessionFile', { path: '../outside.txt', before: 'x', revision: '' }), /outside|cannot be changed/);
    assert.equal(readFileSync(join(home, 'outside.txt'), 'utf8'), 'outside');
    assert.match(await refused('revertSessionFile', { path: 'planned.txt' }), /Invalid file change/);
    step('changes pane: reverting a file is refused when it changed since it was shown, and never leaves the chat folder');

  });

  group('screenshots', ['deep-links'], async () => {
  // ---- Screenshot capture into chat -------------------------------------------------------------
    // The real screen is never read in this test (it would also raise the macOS permission prompt):
    // the system capture calls are replaced with fakes that return solid images.
    const fakeImage = (width, height) => nativeImage.createFromBitmap(Buffer.alloc(width * height * 4, 180), { width, height });
    const { screen: electronScreen } = await import('electron');
    const mainDisplay = electronScreen.getDisplayNearestPoint(electronScreen.getCursorScreenPoint());
    let screenAccess = 'denied';
    let captureCalls = 0;
    systemPreferences.getMediaAccessStatus = () => screenAccess;
    desktopCapturer.getSources = async options => {
      captureCalls += 1;
      const size = options.thumbnailSize;
      const all = [
        { id: 'screen:1:0', name: 'Entire screen', display_id: String(mainDisplay.id), thumbnail: fakeImage(size.width, size.height) },
        { id: 'window:42:0', name: 'Fixture window', display_id: '', thumbnail: fakeImage(size.width, size.height) },
        { id: 'window:43:0', name: 'Hidden window', display_id: '', thumbnail: nativeImage.createEmpty() },
      ];
      return all.filter(source => options.types.includes(source.id.split(':')[0]));
    };
    const openScreenshotPicker = async () => {
      await evaluate(`document.querySelector('button[title="Add attachment"]').click()`);
      assert.ok(await clickButton('Take a screenshot'), 'The attachment menu must offer a screenshot');
    };

    // Without the macOS permission the picker explains it and captures nothing.
    await openScreenshotPicker();
    if (process.platform === 'darwin') {
      await waitFor(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes('Open System Settings')`), 'The permission must be explained');
      assert.equal(captureCalls, 0, 'Nothing may be captured without permission');
      assert.equal((await api('captureRegion')).status, 'permission-needed');
      assert.equal((await api('captureSource', 'screen:1:0')).status, 'permission-needed');
      await shot('screenshot-permission');
      await clickButton('Not now');
      screenAccess = 'granted';
      await openScreenshotPicker();
    }
    step('screenshot: without the screen-recording permission the app explains it and captures nothing');

    // With permission: screens and windows are listed (unusable ones left out) and one click attaches.
    await waitFor(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes('Fixture window')`), 'The picker did not list the windows');
    const picker = await evaluate(`document.querySelector('[role="dialog"]').innerText`);
    assert.ok(picker.includes('Select an area') && picker.includes('Entire screen') && !picker.includes('Hidden window'));
    await shot('screenshot-picker');
    await clickButton('Fixture window');
    await waitFor(async () => (await evaluate(`!document.querySelector('[role="dialog"]')`)), 'The picker must close after a capture');
    const beforeSend = (await evaluate('window.agentApi.getState()')).messages.length;
    await waitFor(() => evaluate(`document.body.innerText.includes('Screenshot_20')`), 'The screenshot was not attached to the message box');
    assert.equal((await evaluate('window.agentApi.getState()')).messages.length, beforeSend, 'A screenshot must be attached, never sent');
    step('screenshot: choosing a window attaches the picture to the message box without sending');

    // Host validation.
    assert.match(await refused('captureSource', 'file:///etc/passwd'), /Choose a screen or window/);
    assert.match(await refused('captureSource', 42), /Choose a screen or window/);
    assert.equal((await api('captureSource', 'window:999:0')).status, 'failed');

    // Region: the overlay appears, only the overlay's own message counts, and the crop is staged.
    const overlayWindow = () => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'FlexCrew screenshot' && !window.isDestroyed());
    let regionResult = evaluate('window.agentApi.captureRegion()');
    await waitFor(() => !!overlayWindow() && !overlayWindow().webContents.isLoading(), 'The region overlay did not open');
    // The application window cannot answer for the overlay.
    await evaluate(`window.electron.ipcRenderer.invoke('capture:region-done', { x: 0, y: 0, width: 500, height: 500 }).catch(() => null)`);
    await sleep(150);
    assert.ok(overlayWindow(), 'Only the overlay may report a region');
    assert.equal(await overlayWindow().webContents.executeJavaScript(`typeof window.captureOverlay.done === 'function' && typeof window.require === 'undefined' && typeof window.agentApi === 'undefined'`), true, 'The overlay must expose only its two messages');
    // Not awaited: the overlay is destroyed while this call is in flight, so it never settles.
    const inOverlay = code => { void overlayWindow().webContents.executeJavaScript(code).catch(() => {}); };
    inOverlay(`window.captureOverlay.done({ x: 20, y: 30, width: 200, height: 100 })`);
    const region = await regionResult;
    assert.equal(region.status, 'captured');
    assert.match(region.attachments[0].name, /^Screenshot_\d{4}-\d{2}-\d{2}_at_/);
    assert.equal(overlayWindow(), undefined, 'The overlay must close after a selection');
    const cropped = nativeImage.createFromDataURL((await api('readAttachmentPreview', region.attachments[0].storedPath)).dataUrl).getSize();
    const scale = captureScale(mainDisplay);
    assert.ok(Math.abs(cropped.width - 200 * scale) <= 2 && Math.abs(cropped.height - 100 * scale) <= 2, `The crop must match the dragged area (got ${cropped.width}x${cropped.height})`);

    // Esc, a stray click and a closed overlay all cancel without capturing.
    for (const cancel of [() => inOverlay('window.captureOverlay.cancel()'), () => inOverlay('window.captureOverlay.done({ x: 5, y: 5, width: 2, height: 2 })'), w => w.close()]) {
      regionResult = evaluate('window.agentApi.captureRegion()');
      await waitFor(() => !!overlayWindow() && !overlayWindow().webContents.isLoading(), 'The region overlay did not open');
      const calls = captureCalls;
      cancel(overlayWindow());
      assert.equal((await regionResult).status, 'cancelled');
      assert.equal(captureCalls, calls, 'A cancelled selection must not read the screen');
    }
    step('screenshot: a dragged area is cropped and attached; Esc, a click or closing the overlay cancels');

  });

  group('parallel', ['deep-links'], async () => {
  // ---- Chats working in parallel ----------------------------------------------------------------
    chatA = (await evaluate('window.agentApi.getState()')).sessionName;
    assert.equal(chatA, codeChat);

    // Chat A asks for approval and waits. Starting a new chat must not stop it.
    // One shared queue of scripted replies, in the order the two chats will ask for them.
    script = [{ tool: 'run_shell', args: { command: 'echo from-chat-a' } }, 'Reply in chat B.', 'Chat A finished.'];
    void evaluate(`window.agentApi.sendMessage('run the command')`);
    await waitFor(() => evaluate(`document.body.innerText.includes('from-chat-a')`), 'Chat A did not ask for approval');
    await evaluate(`window.agentApi.newSession('chat')`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'The new chat did not open');
    state = await evaluate('window.agentApi.getState()');
    chatB = state.sessionName;
    assert.notEqual(chatB, chatA);
    assert.equal(state.processing, false, 'The new chat is idle');
    let seen = await activity();
    assert.deepEqual(seen.running, [chatA], 'Chat A must still be working in the background');
    assert.deepEqual(seen.waiting.map(w => [w.sessionName, w.kind]), [[chatA, 'approval']], 'Its approval must be in the inbox');
    assert.ok(seen.waiting[0].summary.length > 0);
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"], [data-testid="inline-approval"]')`), false, 'Chat A\'s approval must not show in chat B');
    // The rail shows the inbox with a count, and the inbox lists the chat without any approve button.
    await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Waiting for you"], button[title="Waiting for you"]')`), 'The inbox button did not appear on the rail');
    await evaluate(`document.querySelector('button[aria-label="Waiting for you"], button[title="Waiting for you"]').click()`);
    await waitFor(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes('Approval')`), 'The inbox did not list the waiting chat');
    const inbox = await evaluate(`document.querySelector('[role="dialog"]').innerText`);
    assert.ok(!/Allow once|Always allow|Deny/.test(inbox), 'The inbox must not offer to approve anything');
    await shot('waiting-inbox');
    await clickButton('Close');
    step('parallel: starting a new chat leaves a working chat running; its approval waits in the inbox');

    // Chat B works while A waits: two agents alive at once.
    await evaluate(`window.agentApi.sendMessage('hello from b')`);
    await idle();
    state = await evaluate('window.agentApi.getState()');
    assert.equal(state.sessionName, chatB);
    assert.ok(state.messages.some(m => String(m.content).includes('Reply in chat B.')));
    assert.ok(!state.messages.some(m => String(m.content).includes('run the command')), 'Chat B must not contain chat A\'s messages');
    assert.deepEqual((await activity()).running, [chatA]);
    step('parallel: a second chat answers while the first is still waiting');

    // Opening A again shows its own approval in its conversation; answering continues A.
    await openChat(chatA);
    state = await evaluate('window.agentApi.getState()');
    assert.equal(state.sessionName, chatA);
    assert.equal(state.processing, true, 'Chat A is still mid-task');
    await waitFor(() => evaluate(`document.querySelector('main [data-testid="inline-approval"]')?.innerText.includes('from-chat-a')`), 'Chat A\'s approval was not shown again in its chat');
    assert.deepEqual((await activity()).waiting, [], 'The open chat\'s approval is not in the inbox');
    await clickButton('Deny');
    await idle();
    state = await evaluate('window.agentApi.getState()');
    assert.ok(state.messages.some(m => String(m.content).includes('Chat A finished.')), 'Chat A must finish its own task');
    assert.ok(!state.messages.some(m => String(m.content).includes('Reply in chat B.')), 'Chat A must not contain chat B\'s messages');
    assert.deepEqual((await activity()).running, []);
    step('parallel: reopening the first chat shows its approval; answering lets it finish');

    // A reply still streaming when the user leaves: the chat finishes in the background.
    script = [{ hold: 'Finished in the background.' }];
    void evaluate(`window.agentApi.sendMessage('long task')`);
    await waitFor(async () => (await activity()).running.includes(chatA), 'Chat A did not start working');
    await sleep(200);
    await openChat(chatB);
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, chatB);
    assert.deepEqual((await activity()).running, [chatA]);
    releaseHeld();
    await waitFor(async () => (await activity()).finished.includes(chatA), 'Chat A did not finish in the background');
    seen = await activity();
    assert.deepEqual(seen.running, []);
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, chatB, 'Finishing in the background must not change the open chat');
    await openChat(chatA);
    state = await evaluate('window.agentApi.getState()');
    assert.ok(state.messages.some(m => String(m.content).includes('Finished in the background.')), 'The background reply must be in the chat');
    assert.equal(state.processing, false);
    assert.ok(!(await activity()).finished.includes(chatA), 'Opening the chat clears its finished mark');
    step('parallel: a chat left mid-reply finishes in the background and keeps its answer');

    // Stop a background chat by name; the open chat is untouched.
    script = [{ hold: 'never shown' }];
    void evaluate(`window.agentApi.sendMessage('another long task')`);
    await waitFor(async () => (await activity()).running.includes(chatA), 'Chat A did not start working');
    await sleep(200);
    await openChat(chatB);
    await evaluate(`window.agentApi.stopSession(${JSON.stringify(chatA)})`);
    await waitFor(async () => !(await activity()).running.includes(chatA), 'Stopping the background chat did not end it');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, chatB);
    releaseHeld();
    assert.ok(await evaluate(`window.agentApi.deleteSession('no-such-chat').then(() => true, () => true)`));
    step('parallel: a background chat can be stopped by name without touching the open chat');

    // The cap on working chats.
    await setLimits({ maxRunningSessions: 1 });
    await openChat(chatA);
    script = [{ hold: 'held under the cap' }];
    void evaluate(`window.agentApi.sendMessage('occupy the only slot')`);
    await waitFor(async () => (await activity()).running.includes(chatA), 'Chat A did not start working');
    await sleep(200);
    await openChat(chatB);
    const beforeCap = (await evaluate('window.agentApi.getState()')).messages.length;
    const capped = await evaluate(`window.agentApi.sendMessage('one too many')`);
    assert.equal(capped.started, false, 'A chat over the cap must not start');
    assert.equal((await evaluate('window.agentApi.getState()')).messages.length, beforeCap, 'A refused message must not be added to the chat');
    assert.equal(capped.waitingForSlot, true, 'A message over the cap is told to wait for a slot (the queue offers it again), not reported as an error');
    const slashCapped = await evaluate(`window.agentApi.sendMessage('/context')`);
    assert.equal(slashCapped.waitingForSlot, undefined, 'A slash command never waits for a slot');
    assert.ok((await evaluate('window.__errors')).some(m => m.includes('already working')), 'A command over the cap still explains the cap');
    // Typed in the composer, a message over the cap waits in the queue and starts by itself when a slot frees.
    await setComposer('queued over the cap');
    await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
    await sleep(1500);
    assert.equal((await evaluate('window.agentApi.getState()')).messages.some(m => m.content === 'queued over the cap'), false, 'The message waits while every slot is taken');
    releaseHeld();
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => m.content === 'queued over the cap'), 'The waiting message did not start when a slot freed', 30000);
    await idle();
    await waitFor(async () => (await activity()).running.length === 0, 'Chat A did not finish');
    await openChat(chatA);
    await idle();
    step('parallel: no more chats work at once than "Maximum running chats" allows');

  });

  group('parallel-modes', ['parallel'], async () => {
  // ---- Design, Diagram, Finance and DataHub chats work in the background too -------------------------
    await setLimits({ maxRunningSessions: 3 });
    for (const mode of ['design', 'diagram', 'finance', 'datahub']) {
      await evaluate(`window.agentApi.newSession(${JSON.stringify(mode)})`);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode, `The ${mode} chat did not open`);
      // Design chats need their output folder before they can work.
      if (mode === 'design') await evaluate(`window.agentApi.setDesignWorkspace(${JSON.stringify(project)})`);
      const modeChat = (await evaluate('window.agentApi.getState()')).sessionName;
      script = [{ hold: `${mode} finished in the background.` }];
      void evaluate(`window.agentApi.sendMessage('long ${mode} task')`);
      await waitFor(async () => (await activity()).running.includes(modeChat), `The ${mode} chat did not start working`);
      await sleep(200);
      await openChat(chatB);
      assert.equal((await evaluate('window.agentApi.getState()')).sessionName, chatB, `Leaving the ${mode} chat must open the other chat`);
      assert.ok((await activity()).running.includes(modeChat), `The ${mode} chat must keep working in the background`);
      releaseHeld();
      await waitFor(async () => (await activity()).finished.includes(modeChat), `The ${mode} chat did not finish in the background`);
      await openChat(modeChat);
      const reopened = await evaluate('window.agentApi.getState()');
      assert.ok(reopened.messages.some(m => String(m.content).includes(`${mode} finished in the background.`)), `The ${mode} chat lost its answer`);
      step(`parallel-modes: a ${mode} chat finishes in the background and keeps its answer`);
    }
    await openChat(chatB);

    // Calls name the chat they were made for: one for a chat that is not open is refused, never sent here.
    const before = (await evaluate('window.agentApi.getState()')).messages.length;
    const stale = await evaluate(`window.agentApi.sendMessage('meant for another chat', undefined, undefined, ${JSON.stringify(chatA)})`);
    assert.equal(stale.started, false);
    assert.equal(stale.staleChat, true, 'A message written for another chat must be refused');
    assert.equal((await evaluate('window.agentApi.getState()')).messages.length, before, 'A refused message must not be added to the open chat');
    assert.equal(await evaluate(`window.agentApi.editMessage('whatever', 'text', ${JSON.stringify(chatA)})`), false);
    assert.ok(await evaluate(`window.agentApi.setPermissionMode('ask', ${JSON.stringify(chatA)}).then(() => false, e => /no longer open/.test(String(e)))`), 'A mode change for another chat must be refused');
    // Stop addressed to a background chat stops that chat, not the open one.
    await openChat(chatA);
    script = [{ hold: 'stopped by name' }];
    void evaluate(`window.agentApi.sendMessage('stop me by name')`);
    await waitFor(async () => (await activity()).running.includes(chatA), 'Chat A did not start working');
    await sleep(200);
    await openChat(chatB);
    await evaluate(`window.agentApi.interrupt(${JSON.stringify(chatA)})`);
    await waitFor(async () => !(await activity()).running.includes(chatA), 'Stop for a named chat did not end it');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, chatB);
    releaseHeld();
    step('parallel-modes: calls name their chat; one for a chat that is not open is refused, Stop reaches the chat it names');
  });

  group('suggestions', ['deep-links'], async () => {
  // ---- Prompt suggestions -------------------------------------------------------------------------
    // The composer of this chat still holds an earlier draft; suggestions only show in an empty one.
    await setComposer('');
    suggestionReply = '"Now add a test for it"';
    script = ['Done with that.'];
    await evaluate(`window.agentApi.sendMessage('do the next step')`);
    await idle();
    await waitFor(async () => (await composer()).placeholder.includes('Now add a test for it'), 'The suggestion did not appear as ghost text');
    const sentBeforeTab = (await evaluate('window.agentApi.getState()')).messages.length;
    assert.equal((await composer()).value, '', 'A suggestion is ghost text, not typed text');
    await shot('prompt-suggestion');
    await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))`);
    await waitFor(async () => (await composer()).value === 'Now add a test for it', 'Tab did not put the suggestion in the message box');
    await sleep(300);
    assert.equal((await evaluate('window.agentApi.getState()')).messages.length, sentBeforeTab, 'Accepting a suggestion must not send it');
    // A slash command and "NONE" produce no suggestion.
    suggestionReply = 'NONE';
    await setComposer('');
    script = ['Another answer.'];
    await evaluate(`window.agentApi.sendMessage('and again')`);
    await idle();
    await sleep(600);
    assert.ok(!(await composer()).placeholder.includes('Tab to use'), 'NONE must show no suggestion');
    step('prompt suggestions: shown as ghost text after an answer, Tab fills the box without sending, NONE shows nothing');

  });

  group('worktree', ['deep-links'], async () => {
  // ---- A Git worktree per chat ------------------------------------------------------------------
    // The current project is not a Git repository: no toggle.
    state = await evaluate('window.agentApi.getState()');
    assert.equal(state.agentMode, 'build');
    assert.equal(state.worktree.available, false);
    assert.equal(await evaluate(`!!document.querySelector(${JSON.stringify(toggleSelector)})`), false, 'The Worktree toggle must be hidden without Git');

    repoProject = realpathSync(mkdtempSync(join(home, 'repo-')));
    gitRun(repoProject, 'init', '-q', '-b', 'main');
    writeFileSync(join(repoProject, 'README.md'), 'hello\n');
    writeFileSync(join(repoProject, '.gitignore'), '.env\n');
    writeFileSync(join(repoProject, '.env'), 'KEY=1\n');
    writeFileSync(join(repoProject, '.worktreeinclude'), '.env\n');
    gitRun(repoProject, 'add', 'README.md', '.gitignore', '.worktreeinclude');
    gitRun(repoProject, 'commit', '-q', '-m', 'first');

    await evaluate(`window.agentApi.newSession('build')`);
    await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(repoProject)})`);
    state = await evaluate('window.agentApi.getState()');
    worktreeChat = state.sessionName;
    assert.deepEqual(state.worktree, { available: true, enabled: false, branch: null, path: null }, 'The toggle is offered, and off by default');
    await waitFor(() => evaluate(`document.querySelector(${JSON.stringify(toggleSelector)})?.getAttribute('aria-checked') === 'false'`), 'The Worktree toggle did not appear');
    assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Start from an issue"]') && !!document.querySelector('button[aria-label="Race models"]')`), true, 'A Git folder offers Issue and Race next to the toggle');
    // The Race button opens the race dialog (the same one the palette opens).
    await evaluate(`document.querySelector('button[aria-label="Race models"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"]')`), 'The Race button did not open the dialog');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(() => evaluate(`!document.querySelector('[role="dialog"]')`), 'The race dialog did not close');

    await evaluate(`document.querySelector(${JSON.stringify(toggleSelector)}).click()`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).worktree?.enabled, 'Turning the toggle on did not create a worktree');
    state = await evaluate('window.agentApi.getState()');
    worktreeDir = state.worktree.path;
    assert.equal(state.sessionName, worktreeChat, 'The same chat continues in the worktree');
    assert.equal(worktreeDir, join(repoProject, '.flexcrew', 'worktrees', worktreeChat));
    assert.equal(state.projectRoot, worktreeDir, 'The agent must work in the worktree');
    assert.equal(state.codeWorkspaceFolder, repoProject, 'The project folder shown stays the project');
    assert.equal(state.worktree.branch, `flexcrew/${worktreeChat}`);
    assert.equal(gitRun(worktreeDir, 'rev-parse', '--abbrev-ref', 'HEAD'), `flexcrew/${worktreeChat}`);
    assert.equal(readFileSync(join(worktreeDir, '.env'), 'utf8'), 'KEY=1\n', 'Ignored files named in .worktreeinclude are copied');
    await waitFor(() => evaluate(`document.querySelector(${JSON.stringify(toggleSelector)})?.getAttribute('aria-checked') === 'true'`), 'The toggle must show it is on');
    assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Race models"]')`), false, 'Issue and Race are offered only before the chat has a worktree');
    await shot('worktree-on');
    step('worktree: the toggle is hidden without Git, off by default, and turning it on moves the chat to its own branch');

    // The agent's edits and the user's commands happen in the worktree, not in the project folder.
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    script = [{ tool: 'write_file', args: { path: 'feature.txt', content: 'made in the worktree' } }, 'Wrote it.'];
    await evaluate(`window.agentApi.sendMessage('add a feature file')`);
    await idle();
    assert.equal(readFileSync(join(worktreeDir, 'feature.txt'), 'utf8'), 'made in the worktree');
    assert.equal(existsSync(join(repoProject, 'feature.txt')), false, 'The project folder must not be touched');
    assert.equal(gitRun(repoProject, 'status', '--porcelain'), '', 'The project must stay clean, with the worktree folder hidden from its status');
    // In a worktree the Changes pane measures against the commit the worktree started from.
    const worktreeChanges = await api('getSessionChanges');
    assert.equal(worktreeChanges.source, 'git');
    assert.match(worktreeChanges.base, /^commit [0-9a-f]{8}$/);
    assert.deepEqual(worktreeChanges.files.map(f => [f.path, f.status]), [['feature.txt', 'added']], 'Only the chat\'s own change is listed (ignored files are not)');
    const worktreeTab = await api('terminalRun', 'pwd');
    await waitFor(async () => (await api('terminalSnapshot')).output[worktreeTab.id]?.includes(worktreeDir), 'Commands must run in the worktree');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    assert.equal(await refused('enableWorktree'), null, 'Asking again for a chat that already has a worktree changes nothing');
    step('worktree: edits and commands happen in the worktree and leave the project folder clean');

  });

  group('pull-request', ['parallel', 'worktree'], async () => {
  // ---- Pull request bar (no network: a repository without a remote, then a host without an adapter)
    let prView = await api('pullRequestStatus');
    assert.equal(prView.mode, 'none');
    assert.match(prView.reason, /origin/, 'Without a remote the bar must say why there is no pull request');
    gitRun(worktreeDir, 'remote', 'add', 'origin', 'https://git.example.com/example/project.git');
    prView = await api('pullRequestStatus');
    assert.equal(prView.mode, 'browser', 'A host without an adapter offers push and open page');
    assert.equal(prView.hostKind, 'unknown', 'A self-hosted name FlexCrew cannot guess is asked about');
    assert.equal(prView.branch, `flexcrew/${worktreeChat}`);
    assert.equal(prView.autoFix, false, 'Auto-fix is off until the user turns it on');
    await evaluate(`document.querySelector('button[aria-label="Changes"]').click()`);
    await waitFor(() => evaluate(`document.querySelector('section[aria-label="Pull request"]')?.innerText.includes('Push and open page') ?? false`), 'The pull request bar did not appear in Changes');
    await shot('pull-request-bar');
    // The assistant drafts the text into the form; nothing is pushed or created by that.
    await evaluate(`[...document.querySelectorAll('section[aria-label="Pull request"] button')].find(b => b.textContent.includes('Push and open page')).click()`);
    await waitFor(() => evaluate(`!!document.querySelector('input[aria-label="Pull request title"]')`), 'The create form did not open');
    sideReplies.push('{"title":"Add the feature file","body":"Adds feature.txt so the chat has something to review."}');
    await evaluate(`[...document.querySelectorAll('section[aria-label="Pull request"] button')].find(b => b.textContent.trim() === 'Draft with assistant').click()`);
    await waitFor(() => evaluate(`document.querySelector('input[aria-label="Pull request title"]')?.value === 'Add the feature file'`), 'The assistant\'s draft did not fill the title');
    assert.ok(await evaluate(`document.querySelector('textarea[aria-label="Pull request description"]').value.includes('Adds feature.txt')`), 'The draft must fill the description');
    await evaluate(`[...document.querySelectorAll('section[aria-label="Pull request"] button')].find(b => b.textContent.trim() === 'Cancel').click()`);
    // A self-hosted server is named once, and the answer is remembered for that host.
    await waitFor(() => evaluate(`!!document.querySelector('select[aria-label="Kind of Git server"]')`), 'The bar did not ask what kind of server this is');
    assert.match(await refused('setPullRequestHostKind', 'git.example.com', 'unknown'), /Choose/);
    assert.match(await refused('setPullRequestHostKind', 'Not A Host', 'gitea'), /server name/);
    prView = await api('setPullRequestHostKind', 'git.example.com', 'bitbucket-cloud');
    assert.equal(prView.hostKind, 'bitbucket-cloud', 'The answer must be used straight away');
    assert.equal(prView.mode, 'browser', 'Bitbucket without an access token still only pushes and opens the page');
    assert.match(prView.reason, /BITBUCKET_ACCESS_TOKEN/, 'The bar must say how to sign in to Bitbucket');
    assert.equal((await evaluate('window.agentApi.getSettings()')).preferences.gitHostKinds['git.example.com'], 'bitbucket-cloud', 'The answer is saved in the preferences');
    await evaluate(`document.querySelector('button[aria-label="Close changes"]').click()`);
    // Issues are offered only where FlexCrew can read them; otherwise the picker says why.
    const issuesHere = await api('issuesAvailability');
    assert.equal(issuesHere.available, false);
    assert.ok(issuesHere.reason.length > 10, 'The picker must explain why issues are not offered');
    await api('setPullRequestHostKind', 'git.example.com', 'gitea');
    gitRun(worktreeDir, 'remote', 'remove', 'origin');
    step('pull request: the Changes view explains a missing remote and offers push-and-open for a host without an adapter; issues say why they are not offered');

    // The chat finds its worktree again whatever folder is selected.
    await openChat(chatB);
    await evaluate(`window.agentApi.newSession('build')`);
    await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(project)})`);
    assert.equal((await evaluate('window.agentApi.getState()')).worktree.available, false);
    await openChat(worktreeChat);
    state = await evaluate('window.agentApi.getState()');
    assert.equal(state.projectRoot, worktreeDir, 'Reopening the chat must reopen its worktree');
    assert.equal(state.codeWorkspaceFolder, repoProject);
    assert.equal(state.worktree.enabled, true);
    step('worktree: a chat reopens in its own worktree whatever folder was selected in between');

    // Removing it: refused for the open chat, and work is never deleted without exact confirmation.
    assert.match(await refused('cleanupWorktree', worktreeChat), /Open another chat first/);
    await openChat(chatB);
    const asked = await api('cleanupWorktree', worktreeChat);
    assert.equal(asked.status, 'needs-confirmation');
    assert.ok(asked.lines.join('\n').includes('feature.txt'), 'The confirmation must list what would be lost');
    assert.equal(existsSync(join(worktreeDir, 'feature.txt')), true);
    const stale = await api('cleanupWorktree', worktreeChat, { uncommitted: [], unpushed: [] });
    assert.equal(stale.status, 'needs-confirmation', 'A confirmation for a different state must not delete anything');
    assert.match(await refused('cleanupWorktree', worktreeChat, { uncommitted: 'x' }), /Invalid confirmation/);
    assert.equal(existsSync(worktreeDir), true);
    assert.deepEqual(await api('cleanupWorktree', worktreeChat, asked.work), { status: 'removed', branch: `flexcrew/${worktreeChat}` });
    assert.equal(existsSync(worktreeDir), false);
    assert.equal(gitRun(repoProject, 'branch', '--list', `flexcrew/${worktreeChat}`), '');
    assert.deepEqual(await api('cleanupWorktree', worktreeChat), { status: 'none' });
    await openChat(chatA);
    step('worktree: removal is refused for the open chat and deletes work only after exactly that loss is confirmed');

  });

  group('other-chats', ['parallel', 'worktree'], async () => {
  // ---- Other chats: list, read, leave a note; suggested tasks -----------------------------------
    // The open chat (A) writes to the Code chat that was made for the worktree check.
    const noteSender = chatA;
    const noteTarget = worktreeChat;
    await openChat(noteSender);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === noteSender, 'Chat A did not open');
    await idle();
    toolResults.length = 0;
    script = [
      { tool: 'list_sessions', args: {} },
      { tool: 'read_session', args: { session: noteTarget } },
      { tool: 'send_session_message', args: { session: noteTarget, message: 'The build is green again.' } },
      { tool: 'suggest_task', args: { title: 'Update the docs', prompt: 'Update the README to describe the new heading.' } },
      'Told the other chat and suggested a follow-up.',
    ];
    const noteTurn = await evaluate(`window.agentApi.sendMessage('tell my other chat the build is green').then(r => ({ started: r.started }), e => ({ error: e.message }))`);
    assert.deepEqual(noteTurn, { started: true }, `The turn did not start: ${JSON.stringify([noteTurn, await activity()])}`);
    await idle();
    assert.ok(toolResults.some(r => r.includes(noteTarget) && r.includes('other chat')), 'list_sessions must list the other Code chat');
    assert.ok(!toolResults.some(r => /\bchat-\d+ \|/.test(r)), 'A Code chat must not see Chat-mode chats');
    assert.ok(toolResults.some(r => r.includes('[OK] The message was left')), 'The note must be delivered');
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Suggested task"]')`), 'The suggested task card did not appear');
    await shot('suggested-task');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionNotes.notes.length, 0, 'The sender must not get its own note');
    await openChat(noteTarget);
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Message from another chat"]')?.innerText.includes('The build is green again.') ?? false`), 'The note did not appear in the other chat');
    await shot('session-note');
    const beforeNote = (await evaluate('window.agentApi.getState()')).messages.length;
    await sleep(300);
    assert.equal((await evaluate('window.agentApi.getState()')).messages.length, beforeNote, 'A note must not become a message by itself');
    await evaluate(`[...document.querySelectorAll('aside[aria-label="Message from another chat"] button')].find(b => b.textContent === 'Dismiss').click()`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionNotes.notes.length === 0, 'Dismiss did not remove the note');
    await openChat(noteSender);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === noteSender, 'Could not return to the sending chat');
    step('other chats: an agent lists and reads Code chats, leaves a note the other chat shows (never sends), and suggests a task as a card');

  });

  group('preview', ['deep-links'], async () => {
  // ---- Dev-server preview ------------------------------------------------------------------------
    previewRoot = (await evaluate('window.agentApi.getState()')).projectRoot;
    mkdirSync(join(previewRoot, '.flexcrew'), { recursive: true });
    writeFileSync(join(previewRoot, 'preview-server.js'), `require('http').createServer((q, r) => r.end('ok')).listen(process.env.PORT, '127.0.0.1', () => console.log('listening-' + process.env.PORT));`);
    writeFileSync(join(previewRoot, '.flexcrew', 'launch.json'), JSON.stringify({ configurations: [{ name: 'web', command: 'node', args: ['preview-server.js'] }] }));
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    toolResults.length = 0;
    script = [{ tool: 'preview_start', args: { name: 'web' } }, { tool: 'preview_logs', args: { name: 'web' } }, 'Started and checked the preview.'];
    await evaluate(`window.agentApi.sendMessage('start the dev server')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The preview turn did not end', 40000);
    const previewStarted = toolResults.find(r => r.includes('is running at http://localhost:'));
    assert.ok(previewStarted, `preview_start must report the page address: ${toolResults.join(' | ').slice(0, 400)}`);
    const previewPort = /port (\d+), chosen by FlexCrew/.exec(previewStarted)?.[1];
    assert.ok(previewPort, 'With no port configured FlexCrew must choose one');
    assert.ok(toolResults.some(r => r.includes(`listening-${previewPort}`)), 'preview_logs must show the server output on the chosen port');
    // The user sees the chat's server and stops it with their own click (the same calls the Tasks pane makes).
    const listed = await evaluate('window.agentApi.listDevServers()');
    assert.deepEqual(listed.map(server => [server.name, server.running]), [['web', true]], 'The open chat lists its dev server');
    assert.ok((await evaluate(`window.agentApi.devServerLogs('web')`)).includes(`listening-${previewPort}`), 'The user can read the server output');
    assert.equal(await evaluate(`window.agentApi.devServerLogs('nope')`), '', 'An unknown server has no output');
    assert.deepEqual(await evaluate(`window.agentApi.stopDevServer(${JSON.stringify('nope')})`).then(list => list.map(server => server.name)), ['web'], 'Stopping an unknown name changes nothing');
    assert.deepEqual(await evaluate(`window.agentApi.stopDevServer('web')`), [], 'Stop ends the server');
    // The agent's own preview_stop works too.
    toolResults.length = 0;
    script = [{ tool: 'preview_start', args: { name: 'web' } }, { tool: 'preview_stop', args: { name: 'web' } }, 'Started and stopped again.'];
    await evaluate(`window.agentApi.sendMessage('start it again and stop it')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The second preview turn did not end', 40000);
    assert.ok(toolResults.some(r => r.includes('[OK] Stopped "web"')), 'preview_stop must stop it');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    step('preview: a dev server from .flexcrew/launch.json starts on a port FlexCrew chose, its output is readable, and it stops');

  });

  group('test-results', ['deep-links'], async () => {
  // ---- Test results as a card -------------------------------------------------------------------
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    previewRoot = (await evaluate('window.agentApi.getState()')).projectRoot;
    writeFileSync(join(previewRoot, 'tap-tests.js'), `console.log('TAP version 13\\n1..2\\nok 1 - adds\\nnot ok 2 - divides\\n  ---\\n  message: expected 2 to equal 1\\n  at: src/math.test.js:8:5\\n  ...'); process.exit(1);`);
    writeFileSync(join(previewRoot, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { test: 'node tap-tests.js' } }));
    toolResults.length = 0;
    script = [{ tool: 'run_tests', args: {} }, 'One test fails.'];
    await evaluate(`window.agentApi.sendMessage('run the tests')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The test turn did not end', 60000);
    assert.ok(toolResults.some(r => r.includes('Tests: 1 failed, 1 passed') && r.includes('src/math.test.js:8 divides')), `run_tests must report the failure with file and line: ${toolResults.join(' | ').slice(0, 500)}`);
    await waitFor(() => evaluate(`[...document.querySelectorAll('section[aria-label="Review findings"]')].some(card => card.innerText.includes('Test failed: divides') && card.innerText.includes('src/math.test.js:8'))`), 'The failed test did not appear as a card');
    await shot('test-failures-card');
    step('tests: run_tests reads the results and shows each failed test as a card with file and line');
    // "Run failed again" sends an ordinary message; the agent then runs the named package script.
    toolResults.length = 0;
    script = [{ tool: 'run_tests', args: { name: 'test' } }, 'Still one failure.'];
    await evaluate(`[...document.querySelectorAll('section[aria-label="Review findings"] button')].find(b => b.textContent.trim() === 'Run failed again').click()`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The rerun turn did not end', 60000);
    assert.ok(await evaluate(`document.body.innerText.includes('Run only this failed test again')`), 'The rerun request must appear as a message from the user');
    assert.ok(toolResults.some(r => r.includes('Tests: 1 failed, 1 passed')), 'The named test command must run');
    step('tests: Run failed again asks the assistant to run just the failures');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
  });

  group('terminal-isolation', ['terminal'], async () => {
    // The terminal belongs to its chat.
    await evaluate(`window.agentApi.newSession('chat')`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'Chat mode did not open');
    assert.deepEqual((await evaluate('window.agentApi.terminalSnapshot()')).tabs, [], 'Another chat must not see this terminal');
    assert.ok(await evaluate(`window.agentApi.terminalRun('echo no').then(() => false, e => /Code and Cowork/.test(e.message))`), 'Chat mode must not run commands');
    assert.ok(await evaluate(`window.agentApi.terminalStop(${JSON.stringify(shellTab.id)}).then(() => false, () => true)`), 'A chat must not reach a tab of another chat');
    step('Run: a terminal is visible only to its own chat; Chat mode offers no Run');

    // Deep link back to the code chat.
    await openLink(`flexcrew://chat/${codeChat}`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === codeChat, 'The chat link did not open the chat');
    await waitFor(async () => (await evaluate('window.agentApi.terminalSnapshot()')).tabs.length === 1, 'The chat lost its terminal tab');
    step('deep link: flexcrew://chat/<name> opens that chat, with its terminal intact');
  });

  group('new-chat', ['deep-links'], async () => {
    // A follow-up chat (suggested task, issue) stays in the folder; a plain new Code chat starts without one.
    const folderBefore = (await evaluate('window.agentApi.getState()')).codeWorkspaceFolder;
    assert.ok(folderBefore, 'This check needs a Code folder');
    assert.equal((await api('newSession', 'build', { keepWorkspace: true })).codeWorkspaceFolder, folderBefore, 'A follow-up chat must keep the folder');
    assert.notEqual((await api('newSession', 'build')).codeWorkspaceFolder, folderBefore, 'A plain new Code chat starts without the folder');
    step('new chat: a follow-up chat keeps the project folder, a plain new one does not');
  });

  group('race', ['worktree'], async () => {
  // ---- Model race: one chat per model, each with its own model and worktree ---------------------
    await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(repoProject)})`);
    await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['fixture-chat','fixture-b'],revision:s.revision,makeDefault:true});return true;})()`);
    await setLimits({ maxRunningSessions: 1 });
    const raceModels = ['compatible:fixture-chat', 'compatible:fixture-b'];
    const raceChoices = await api('raceOptions');
    assert.deepEqual(raceChoices.models.map(m => m.id), raceModels, 'Both enabled models can race');
    assert.equal(raceChoices.problem, undefined);
    assert.ok(await evaluate(`window.agentApi.startRace(${JSON.stringify({ models: raceModels, prompt: 'add a file' })}).then(() => false, e => /Maximum running chats/.test(e.message))`), 'A race over the running-chat cap must not start');
    await setLimits({ maxRunningSessions: 3 });
    requestModels.length = 0;
    script = [];
    reply = 'Done by this model.';
    const raced = await api('startRace', { models: raceModels, prompt: 'add a file' });
    assert.equal(raced.group.candidates.length, 2);
    await waitFor(async () => (await activity()).running.length === 0, 'The race candidates did not finish', 30000);
    await idle();
    assert.ok(requestModels.includes('fixture-chat') && requestModels.includes('fixture-b'), `Each candidate must call its own model: ${[...new Set(requestModels)]}`);
    for (const candidate of raced.group.candidates) {
      await openChat(candidate.sessionName);
      const candidateState = await evaluate('window.agentApi.getState()');
      assert.equal(candidateState.model, candidate.model, 'A candidate keeps its own model when reopened');
      assert.equal(candidateState.worktree.enabled, true, 'Each candidate works in its own worktree');
    }
    assert.equal((await evaluate('window.agentApi.getSettings()')).providers.find(p => p.id === 'compatible').model, 'fixture-chat', 'A race must not change the default model');
    let raceReport = await api('raceReport', raced.group.id);
    assert.deepEqual(raceReport.candidates.map(c => c.state), ['finished', 'finished']);
    [keptChat, otherChat] = raced.group.candidates.map(c => c.sessionName);
    await api('keepRaceCandidate', raced.group.id, keptChat);
    raceReport = await api('raceReport', raced.group.id);
    assert.deepEqual(raceReport.candidates.map(c => c.kept), [true, false]);
    const afterKeep = await api('listSessions');
    assert.equal(afterKeep.find(chat => chat.name === otherChat).archived, true, 'Keeping one archives the others');
    assert.ok(!afterKeep.find(chat => chat.name === keptChat).archived, 'The kept chat stays');
    assert.equal(existsSync(join(repoProject, '.flexcrew', 'worktrees')), true, 'Archiving deletes nothing at that moment');
    step('race: one chat per model with its own model and worktree, the cap is respected, the default model is untouched, keep archives the rest');

  });

  group('timeline', ['race'], async () => {
  // ---- Timeline: turns, what each changed, and fork from a turn ---------------------------------
    await openChat(keptChat);
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    reply = 'ok';
    script = [{ tool: 'write_file', args: { path: 'tl.txt', content: 'one' } }, 'Wrote one.'];
    await evaluate(`window.agentApi.sendMessage('write one')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The first timeline turn did not end');
    script = [{ tool: 'write_file', args: { path: 'tl.txt', content: 'two' } }, 'Wrote two.'];
    await evaluate(`window.agentApi.sendMessage('write two')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The second timeline turn did not end');
    const sourceState = await evaluate('window.agentApi.getState()');
    sourceDir = sourceState.worktree.path;
    assert.equal(readFileSync(join(sourceDir, 'tl.txt'), 'utf8').trim(), 'two');
    const timelineView = await api('timelineView');
    assert.equal(timelineView.forkProblem, undefined);
    const turnOne = timelineView.turns.find(turn => turn.title === 'write one');
    const turnTwo = timelineView.turns.find(turn => turn.title === 'write two');
    assert.deepEqual([turnOne.files, turnTwo.files], [['tl.txt'], ['tl.txt']], 'Each turn lists the file it changed');
    const firstChange = (await api('timelineChanges', turnOne.index))[0];
    assert.equal(firstChange.status, 'added');
    assert.equal(firstChange.after.trim(), 'one', 'A turn is shown up to its own last edit, not the present');
    assert.equal((await api('timelineChanges', turnTwo.index))[0].before.trim(), 'one');
    forked = await api('forkFromTurn', turnOne.index);
    const forkState = await evaluate('window.agentApi.getState()');
    assert.equal(forkState.sessionName, forked.sessionName, 'The fork opens');
    assert.notEqual(forked.sessionName, keptChat);
    assert.equal(forkState.worktree.enabled, true, 'The fork has its own worktree');
    assert.notEqual(forkState.worktree.path, sourceDir);
    assert.equal(readFileSync(join(forkState.worktree.path, 'tl.txt'), 'utf8').trim(), 'one', 'The fork holds the files as they were after that turn');
    assert.equal(readFileSync(join(sourceDir, 'tl.txt'), 'utf8').trim(), 'two', 'The original chat is untouched');
    const userTurns = state => state.messages.filter(message => message.role === 'user').map(message => message.content);
    assert.ok(userTurns(forkState).includes('write one') && !userTurns(forkState).includes('write two'), 'The fork has the conversation up to that turn');
    await openChat(keptChat);
    assert.ok(userTurns(await evaluate('window.agentApi.getState()')).includes('write two'), 'The original conversation is intact');
    // Restore files to here: the files go back, the conversation stays, and what was replaced is saved first.
    const restored = await api('restoreFilesToTurn', turnOne.index);
    assert.equal(restored.restored, 1);
    assert.equal(readFileSync(join(sourceDir, 'tl.txt'), 'utf8').trim(), 'one', 'The file is back as it was after that turn');
    assert.equal(readFileSync(join(restored.backup, 'tl.txt'), 'utf8').trim(), 'two', 'What was replaced is saved');
    assert.ok(userTurns(await evaluate('window.agentApi.getState()')).includes('write two'), 'The conversation is not rewritten');
    writeFileSync(join(sourceDir, 'tl.txt'), 'two');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    step('timeline: turns list their files, a turn shows its own diff, and a fork gets that turn\'s files and history in a new worktree');

  });

  group('dock', ['timeline'], async () => {
  // ---- Dock: Changes and Timeline beside the chat, remembered per chat ---------------------------
    assert.equal(await dockExists(), false, 'No dock until a pane is docked');
    await evaluate(`document.querySelector('button[aria-label="Changes"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Dock beside chat"]')`), 'The Changes dialog did not offer Dock');
    await evaluate(`document.querySelector('button[aria-label="Dock beside chat"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Changes"][data-docked="true"]')`), 'Changes did not dock beside the chat');
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"][aria-label="Changes"]')`), false, 'A docked pane is not also a dialog');
    assert.ok(await evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] nav[aria-label="Changed files"] button')`), 'The docked pane lists the changed files');
    assert.deepEqual(JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root.panes, ['changes'], 'The dock is remembered for this chat');
    await shot('dock-changes');
    // Another chat has its own (empty) dock; coming back restores this one, here with a second pane as a tab.
    await openChat(forked.sessionName);
    await waitFor(async () => !(await dockExists()), 'Another chat must not show this chat\'s dock');
    await evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['changes', 'timeline'], active: 'timeline' } }))`);
    await openChat(keptChat);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Timeline"][data-docked="true"]')`), 'The saved dock did not come back with the Timeline');
    assert.equal(await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] .dv-tab').length`), 2, 'Both panes are tabs of the dock');
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] ol[aria-label="Turns"] li')`), 'The docked Timeline did not list turns');
    // A turn that changed files can be copied as a patch.
    const turnCount = await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] ol[aria-label="Turns"] li button').length`);
    clipboard.writeText('');
    for (let index = 0; index < turnCount && !clipboard.readText().includes('+++ b/'); index += 1) {
      await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] ol[aria-label="Turns"] li button')[${index}]?.click()`);
      await sleep(400);
      win.show(); win.focus(); win.webContents.focus();
      await win.webContents.executeJavaScript(`[...document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Timeline"] button')].find(b => b.textContent.trim() === 'Copy patch')?.click()`, true);
      await sleep(300);
    }
    assert.ok(clipboard.readText().includes('+++ b/'), 'Copy patch in the Timeline did not copy a turn\'s changes');
    await shot('dock-tabs');
    // Closing the panes empties the dock and forgets the layout.
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Timeline"] button[aria-label^="Close"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Changes"]') && !document.querySelector('section[aria-label="Timeline"]')`), 'Closing the Timeline must leave Changes docked');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close changes"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the last pane must remove the dock');
    assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`), null, 'An empty dock is not kept');
    // Terminal and the file viewer dock the same way; the terminal leaves its drawer while docked.
    await evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['terminal'], active: 'terminal' } }))`);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Terminal'), 'The Terminal pane did not dock');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="New terminal tab"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Terminal"] [role="tab"]')`), 'A terminal tab did not open in the docked pane');
    assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Terminal"]').length`), 1, 'A docked terminal is not also a drawer');
    await shot('dock-terminal');
    await evaluate(`document.querySelector('button[aria-label="Close terminal pane"]').click()`);
    await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"]') && !!document.querySelector('section[aria-label="Terminal"]:not([data-docked])')`), 'Closing the pane must give the terminal back to the drawer');
    await evaluate(`document.querySelector('button[aria-label="Dock terminal beside chat"]').click()`);
    await waitFor(() => docked('Terminal'), 'The drawer\'s Dock button did not dock the terminal');
    await evaluate(`document.querySelector('button[aria-label="Close terminal pane"]').click()`);
    await evaluate(`document.querySelector('button[aria-label="Hide terminal"]')?.click()`);
    // File: open one from the chat, dock it, and it shows the file inside the dock.
    await evaluate(`localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['files'], active: 'files' } }))`);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('File'), 'The File pane did not dock');
    assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="File"]').textContent.includes('No file open')`), 'An empty File pane says so');
    await evaluate(`Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().endsWith('Open')).pop().click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="File"] .monaco-editor .view-line')`), 'The file did not open in the docked pane');
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"]')`), false, 'A docked file is not also a dialog');
    await shot('dock-file');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close viewer"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the file must remove the dock');
    // Plan lists the agent's steps; Browser is the chat's one browser, docked instead of in the side panel.
    await setDock(['plan']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Plan'), 'The Plan pane did not dock');
    assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Plan"]').textContent.includes('No active plan')`), 'An empty Plan says so');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the Plan must remove the dock');
    // Docking the browser from the side panel moves it: one browser on screen, in the dock.
    if (await evaluate(`!!document.querySelector('button[aria-label="Open sidebar"]')`)) await evaluate(`document.querySelector('button[aria-label="Open sidebar"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Open browser"]')`), 'The side panel offers no browser button');
    await evaluate(`document.querySelector('button[aria-label="Open browser"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Dock browser beside chat"]')`), 'The side-panel browser has no Dock button');
    assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Browser"]').length`), 1, 'One browser in the side panel');
    await evaluate(`document.querySelector('button[aria-label="Dock browser beside chat"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Browser"]')`), 'The browser did not dock');
    assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Browser"]').length`), 1, 'A docked browser is not also in the side panel');
    await shot('dock-browser');
    // Behind another tab the page must be hidden, not squeezed to nothing; in front it is attached again.
    await setDock(['plan', 'browser']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Plan'), 'The Plan did not come back in front of the browser tab');
    assert.equal(await evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] .dv-tab').length`), 2, 'Plan and Browser are tabs');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Browser"]')`), 'Closing the Plan must show the browser');
    // The page can leave the pane for a window of its own (the host moves the native page) and come back.
    await api('dataHubBrowserOpen', keptChat, `${endpoint.replace(/\/v1\/?$/, '')}/`);
    const browserWindows = () => BrowserWindow.getAllWindows().filter(window => !window.isDestroyed() && window.getTitle().includes('FlexCrew Popout'));
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out browser"]')`), 'The browser pane did not offer a window of its own');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out browser"]').click()`);
    await waitFor(async () => (await api('dataHubBrowserState', keptChat)).poppedOut === true && browserWindows().length === 1, 'The page did not move to its own window');
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Dock browser back"]')`), 'The pane did not offer to put the page back');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Dock browser back"]').click()`);
    await waitFor(async () => (await api('dataHubBrowserState', keptChat)).poppedOut !== true && browserWindows().length === 0, 'The page did not come back to the pane');
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out browser"]')`), 'The pane did not go back to offering a window');
    step('dock: the browser page moves to a window of its own from the pane and back');
    await evaluate(`document.querySelector('button[aria-label="Close browser pane"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the browser pane must remove the dock');
    assert.equal(await evaluate(`document.querySelectorAll('section[aria-label="Browser"]').length`), 0, 'The closed browser pane is not drawn again in the side panel');
    // Several files as tabs in the File pane: each keeps its own editor, the one in front shows.
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    reply = 'Wrote tabs.';
    script = [{ tool: 'write_file', args: { path: 'tabs-two.txt', content: 'second file' } }, 'Wrote tabs.'];
    await evaluate(`window.agentApi.sendMessage('write the second file')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The tabs turn did not end', 20000);
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    await setDock(['files']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('File'), 'The File pane did not dock for the tabs check');
    // The chat's file cards each end in an Open button: the last is tabs-two.txt, the first tl.txt.
    const openCard = from => evaluate(`(() => { const buttons = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().endsWith('Open') && !b.closest('aside[aria-label="Docked panes"]')); const button = buttons.at(${from}); if (!button) return false; button.click(); return true; })()`);
    const tabCount = () => evaluate(`document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Open files"] [role="tab"]').length`);
    const tabNames = () => evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Open files"] [role="tab"]')).map(tab => tab.textContent.trim() + (tab.getAttribute('aria-selected') === 'true' ? '*' : ''))`);
    assert.equal(await openCard(-1), true, 'A chat card opens tabs-two.txt');
    await waitFor(async () => (await tabCount()) === 1, 'The first file did not open as a tab');
    assert.equal(await openCard(0), true, 'A chat card opens tl.txt');
    await waitFor(async () => (await tabCount()) === 2, 'The second file did not open as a second tab');
    assert.equal(await openCard(0), true);
    await sleep(300);
    assert.equal(await tabCount(), 2, 'Opening an open file again does not add a tab');
    assert.deepEqual(await tabNames(), ['tabs-two.txt', 'tl.txt*'], 'The file opened last is in front');
    await waitFor(() => evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] .monaco-editor .view-line')).some(line => line.offsetParent !== null && line.textContent.includes('two'))`), 'The front tab did not show its file', 15000);
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Open files"] [role="tab"]').click()`);
    assert.deepEqual(await tabNames(), ['tabs-two.txt*', 'tl.txt'], 'A tab can be brought to the front');
    await waitFor(() => evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] .monaco-editor .view-line')).some(line => line.offsetParent !== null && line.textContent.includes('second'))`), 'The other tab did not show its file', 15000);
    await shot('dock-file-tabs');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close tabs-two.txt"]').click()`);
    await waitFor(async () => (await tabCount()) === 1, 'Closing a tab did not close it');
    assert.deepEqual(await tabNames(), ['tl.txt*'], 'Closing the front tab brings another forward');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close tl.txt"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the last tab closes the pane');

    // Another chat beside this one: read only, same kind of chat, bounded text.
    const offered = await api('chatViewList');
    assert.ok(offered.some(chat => chat.name === forked.sessionName), 'A chat of the same kind is offered');
    assert.equal(offered.some(chat => chat.name === keptChat), false, 'The open chat is not offered beside itself');
    const viewed = await api('chatViewRead', forked.sessionName);
    assert.ok(viewed.messages.some(message => message.role === 'user' && message.text === 'write one'), 'The chat beside shows its messages');
    assert.equal(await api('chatViewRead', 'no-such-chat'), null, 'A chat that is not offered reads as missing');
    assert.equal(await api('chatViewRead', keptChat), null, 'The open chat is not readable through the side view');
    await evaluate(`localStorage.setItem(${JSON.stringify('flexcrew.chatview.v1.' + keptChat)}, ${JSON.stringify(forked.sessionName)})`);
    await setDock(['chat']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Chat beside'), 'The Chat pane did not dock');
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]')?.textContent.includes('write one')`), 'The chat beside did not show its messages');
    assert.equal(await evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Chat beside"] textarea')`), true, 'A Code chat beside a Code chat has a composer');
    await shot('dock-chat-beside');
    await evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] button')).find(b => b.textContent.trim() === 'Open').click()`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === forked.sessionName, 'Open did not open the chat shown beside');
    assert.equal(await api('besideState', forked.sessionName), null, 'The chat opened from the pane is no longer beside');
    await openChat(keptChat);
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close chat pane"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the chat pane must remove the dock');
    // A Code chat beside the open one is written to through its own host: nothing reaches the open chat.
    assert.equal(offered.find(chat => chat.name === forked.sessionName)?.writable, true, 'A Code chat beside a Code chat can be written to');
    assert.match(await refused('besideSend', forked.sessionName, 'too early'), /not shown beside/, 'Nothing can be sent to a chat that is not beside');
    assert.match(await refused('besideOpen', keptChat), /already open/, 'The open chat cannot be put beside itself');
    assert.match(await refused('besideOpen', 'no-such-chat'), /not available|Only Code/, 'A chat that does not exist is refused');
    const besideState = await api('besideOpen', forked.sessionName);
    assert.equal(besideState.sessionName, forked.sessionName);
    assert.ok(besideState.messages.some(message => message.role === 'user' && message.content === 'write one'), 'The chat beside is loaded from its own history');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, keptChat, 'The open chat stays open');
    assert.equal((await evaluate('window.agentApi.getState()')).worktree?.path, sourceDir, 'The open chat keeps its own folder');
    await evaluate(`window.__besideEvents = []; window.__besideOff = window.agentApi.onBesideEvent(event => window.__besideEvents.push(event.channel + ':' + event.sessionName)); true`);
    reply = 'Beside reply one.';
    script = [];
    assert.deepEqual(await api('besideSend', forked.sessionName, 'hello beside').then(result => result.started), true);
    await waitFor(async () => (await api('besideState', forked.sessionName)).messages.some(message => message.content?.includes?.('Beside reply one.')), 'The chat beside did not answer');
    const besideEvents = await evaluate('window.__besideEvents');
    assert.ok(besideEvents.includes(`agent:turn-end:${forked.sessionName}`), 'The chat beside streams its own events, tagged with its name');
    const openMessages = (await evaluate('window.agentApi.getState()')).messages;
    assert.equal(openMessages.some(message => message.content === 'hello beside' || message.content?.includes?.('Beside reply one.')), false, 'The open chat did not see the message');
    // A file staged for the chat beside goes out with its message; a file staged for another chat is refused.
    const besideFile = await api('stageAttachmentBlobs', forked.sessionName, [{ name: 'note.txt', mimeType: 'text/plain', data: Buffer.from('attached beside').toString('base64') }]);
    assert.equal(besideFile.length, 1);
    const otherFile = await api('stageAttachmentBlobs', keptChat, [{ name: 'other.txt', mimeType: 'text/plain', data: Buffer.from('not for you').toString('base64') }]);
    assert.match(await refused('besideSend', forked.sessionName, 'with a file', otherFile), /not staged for this chat/, 'A file staged for another chat is refused');
    reply = 'Beside reply with file.';
    assert.deepEqual(await api('besideSend', forked.sessionName, 'with a file', besideFile).then(result => result.started), true);
    await waitFor(async () => (await api('besideState', forked.sessionName)).messages.some(message => message.content?.includes?.('Beside reply with file.')), 'The chat beside did not answer the message with a file');
    assert.equal((await api('besideState', forked.sessionName)).messages.some(message => message.role === 'user' && message.content === 'with a file' && message.attachments?.some(file => file.name === 'note.txt')), true, 'The file is on the message');
    await evaluate('window.__besideOff(); true');
    // Opening it as the main chat promotes the same host; it is no longer beside.
    await api('switchSession', forked.sessionName);
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, forked.sessionName);
    assert.ok((await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'hello beside'), 'The promoted chat keeps what was said beside');
    assert.equal(await api('besideState', forked.sessionName), null, 'A chat that became the open chat is no longer beside');
    await openChat(keptChat);
    // In the pane: type, send, read the answer, close.
    await setDock(['chat']);
    await evaluate(`localStorage.setItem(${JSON.stringify('flexcrew.chatview.v1.' + keptChat)}, ${JSON.stringify(forked.sessionName)})`);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] textarea[aria-label="Message to this chat"]:not([disabled])')`), 'The chat pane did not offer a composer');
    reply = 'Beside reply two.';
    await evaluate(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the pane'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor(() => evaluate(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled');
    await evaluate(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('Beside reply two.')`), 'The pane did not show the answer', 20000);
    assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('typed in the pane')`), 'The pane shows what was typed');
    await shot('dock-chat-writable');
    // An approval the second chat raises is drawn in the pane (not in the open chat) and answering it lets the chat finish.
    script = [{ tool: 'write_file', args: { path: 'beside-approval.txt', content: 'from beside' } }, 'Wrote it beside.'];
    reply = 'Wrote it beside.';
    await evaluate(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'write a file please'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor(() => evaluate(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled for the approval check');
    await evaluate(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] [role="alert"][aria-label="Approval needed"]')`), 'The second chat\'s approval did not appear in its pane', 20000);
    assert.equal(await evaluate(`!!document.querySelector('main [role="alert"][aria-label="Approval needed"]') && !document.querySelector('aside[aria-label="Docked panes"] [role="alert"][aria-label="Approval needed"]')`), false, 'The approval belongs to the pane');
    assert.equal(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('Wrote it beside.')`), false, 'The chat waits for the approval');
    await shot('dock-chat-approval');
    await evaluate(`[...document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Approval needed"] button')].find(b => b.textContent.trim() === 'Allow once').click()`);
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [aria-label="Messages"]').textContent.includes('Wrote it beside.')`), 'Answering the approval did not let the chat finish', 20000);
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close chat pane"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the chat pane must remove the dock');
    await waitFor(async () => (await api('besideState', forked.sessionName)) === null, 'Closing the pane must close the chat beside');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, keptChat);
    // Dragging a tab onto the edge of the pane splits the dock; the arrangement is read back into the layout and kept.
    await setDock(['plan', 'tasks']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Plan'), 'The Plan and Tasks tabs did not come back for the drag check');
    const dragResult = await evaluate(`(async () => {
      const aside = document.querySelector('aside[aria-label="Docked panes"]');
      const tab = [...aside.querySelectorAll('.dv-tab')].find(t => t.textContent.includes('Tasks'));
      const content = aside.querySelector('.dv-content-container');
      if (!tab || !content) return 'no tab or content';
      const data = new DataTransfer();
      const fire = (target, type, x, y) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: y }));
      const box = content.getBoundingClientRect();
      const x = box.right - 8, y = box.top + box.height / 2;
      fire(tab, 'dragstart', 0, 0);
      for (const type of ['dragenter', 'dragover']) fire(content, type, x, y);
      await new Promise(resolve => setTimeout(resolve, 100));
      fire(content, 'drop', x, y);
      fire(tab, 'dragend', x, y);
      return 'dropped';
    })()`);
    assert.equal(dragResult, 'dropped', 'The synthetic drag could not be performed');
    await waitFor(async () => JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root.kind === 'split', 'Dropping a tab on the pane edge did not split the dock', 8000);
    const split = JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root;
    assert.equal(split.direction, 'row', 'A drop on the right edge puts the tab beside the other');
    assert.deepEqual(split.children.map(child => child.panes), [['plan'], ['tasks']], 'Each pane is in its own group, Tasks on the right');
    await shot('dock-split');
    // Dragging the divider resizes the two groups, and the new sizes are kept.
    const resized = await evaluate(`(async () => {
      const sash = document.querySelector('aside[aria-label="Docked panes"] .dv-sash');
      if (!sash) return 'no sash';
      const box = sash.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const mouse = (target, type, clientX) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      mouse(sash, 'pointerdown', x);
      for (const step of [-20, -60, -100]) { mouse(document, 'pointermove', x + step); await new Promise(resolve => setTimeout(resolve, 30)); }
      mouse(document, 'pointerup', x - 100);
      return 'dragged';
    })()`);
    assert.equal(resized, 'dragged', 'The divider could not be dragged');
    await waitFor(async () => {
      const sizes = JSON.parse(await evaluate(`localStorage.getItem(${JSON.stringify(dockKey())})`)).root.sizes;
      return Array.isArray(sizes) && sizes[0] < 0.45;
    }, 'Dragging the divider left did not shrink the first pane and keep the sizes', 8000);
    await setDock(['plan']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
    await waitFor(async () => !(await dockExists()), 'The dock did not close after the drag check');
    step('dock: Changes, Timeline, Terminal, a file, Plan, the Browser and another chat (read only) dock beside the chat, the layout is remembered per chat, closing empties the dock');

  });

  group('tasks', ['timeline'], async () => {
  // ---- Tasks pane: commands the agent started in the background, with Stop ---------------------------
    await setDock(['tasks']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Tasks'), 'The Tasks pane did not dock');
    assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('No background tasks')`), 'An empty Tasks pane says so');
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    reply = 'Started.';
    script = [{ tool: 'start_background_task', args: { command: 'echo task-output-marker; sleep 60' } }, 'Started.'];
    await evaluate(`window.agentApi.sendMessage('start a task')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The background task turn did not end', 20000);
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('sleep 60')`), 'The docked Tasks pane did not list the running task', 10000);
    assert.ok(await evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('1 running')`), 'The pane counts running tasks');
    const taskBox = await evaluate(`(() => { const el = document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]'); const r = el.getBoundingClientRect(); const aside = document.querySelector('aside[aria-label="Docked panes"]').getBoundingClientRect(); const chat = document.querySelector('textarea')?.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), asideW: Math.round(aside.width), vis: getComputedStyle(el).visibility, op: getComputedStyle(el).opacity, win: innerWidth, chatW: chat ? Math.round(chat.width) : null }; })()`);
    console.log('tasks pane box', JSON.stringify(taskBox));
    assert.ok(taskBox.w > 200 && taskBox.h > 150 && taskBox.vis === 'visible' && taskBox.op === '1', 'The docked Tasks pane has a real size and is visible');
    await sleep(1200);
    // Output shows the end of the task's log.
    await evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Tasks"] button')).find(b => b.textContent.trim() === 'Output').click()`);
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"] pre')?.textContent.includes('task-output-marker') ?? false`), 'The task output did not show', 10000);
    await shot('dock-tasks');
    await evaluate(`Array.from(document.querySelectorAll('aside[aria-label="Docked panes"] button')).find(b => b.title === 'Stop task').click()`);
    await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('1 running')`), 'Stop did not stop the task', 10000);
    // Clear finished removes the stopped task from the list.
    await waitFor(() => evaluate(`!![...document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Tasks"] button')].find(b => b.textContent.trim() === 'Clear finished')`), 'Clear finished was not offered for a stopped task', 10000);
    await evaluate(`[...document.querySelectorAll('aside[aria-label="Docked panes"] section[aria-label="Tasks"] button')].find(b => b.textContent.trim() === 'Clear finished').click()`);
    await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tasks"]').textContent.includes('echo task-output-marker')`), 'Clear finished did not remove the task', 10000);
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close tasks"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the Tasks pane must remove the dock');
    step('tasks: a running background task appears in the docked pane, counts as running, and Stop ends it');

  });

  group('design-compare', ['deep-links'], async () => {
  // ---- compare_to_design: a design screen against the running page ------------------------------------
    const root = (await evaluate('window.agentApi.getState()')).projectRoot;
    const packageDir = join(root, '.flexcrew', 'design-handoff', 'design-fixture');
    mkdirSync(packageDir, { recursive: true });
    const box = (id, fill) => ({ id, type: 'rectangle', x: 16, y: 16, width: 208, height: 112, fill });
    writeFileSync(join(packageDir, 'design.json'), JSON.stringify({ version: 1, name: 'Fixture', updatedAt: new Date().toISOString(), artboards: [{ id: 'a1', name: 'Home', width: 400, height: 300, background: '#ffffff', elements: [box('r1', '#0000ff')] }] }));
    // The "running build": the same screen, but the box is red instead of blue.
    const page = createServer((request, response) => {
      response.setHeader('Content-Type', 'text/html');
      response.end('<!doctype html><html><body style="margin:0;background:#ffffff"><div style="position:absolute;left:16px;top:16px;width:208px;height:112px;background:#ff0000"></div></body></html>');
    });
    await new Promise(resolve => page.listen(0, '127.0.0.1', resolve));
    const address = `http://localhost:${page.address().port}/home`;
    try {
      await evaluate(`window.agentApi.setPermissionMode('act')`);
      toolResults.length = 0;
      script = [{ tool: 'compare_to_design', args: { screen: 'Home', url: address } }, 'The box is the wrong colour.'];
      // The page on this computer is asked about; this stands in for the user's click on Allow once.
      await evaluate(`window.__designApprovals = []; window.agentApi.onApprovalNeeded(request => { window.__designApprovals.push(request.type); window.agentApi.approve(request.id, 'once'); }); true`);
      await evaluate(`window.agentApi.sendMessage('check the build against the design')`);
      await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The design check turn did not end', 60000);
      assert.ok((await evaluate('window.__designApprovals')).includes('web_browser'), 'Loading a page on this computer asks first');
      // The card (a message in the chat) carries the regions the user and the agent saw.
      const told = JSON.stringify((await evaluate('window.agentApi.getState()')).messages.map(message => message.content));
      assert.match(told, /design-compare/, `The chat holds the design check card: ${told.slice(0, 300)}`);
      assert.match(told, /#0000ff/, 'The regions name the design colour');
      assert.match(told, /#ff0000/, 'The regions name the build colour');
      await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Design check"] img[alt="Design"]') && !!document.querySelector('section[aria-label="Design check"] img[alt="Build"]')`), 'The design check card did not show both pictures', 15000);
      assert.ok(await evaluate(`document.querySelector('section[aria-label="Design check"] ul[aria-label="Differences"]')?.textContent.includes('#0000ff')`), 'The card lists the region with both colours');
      await evaluate(`[...document.querySelectorAll('section[aria-label="Design check"] button')].find(b => b.textContent.trim() === 'Slider').click()`);
      await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Design check"] input[type="range"]')`), 'The slider view did not open');
      await shot('design-compare');
      // The route is remembered beside the package, and the host serves only valid ids.
      assert.deepEqual(JSON.parse(readFileSync(join(packageDir, 'routes.json'), 'utf8')), { Home: '/home' });
      assert.equal(await evaluate(`window.agentApi.designComparePicture('../../etc/passwd', 'design')`), null);
      assert.equal(await evaluate(`window.agentApi.designComparePicture('0123456789abcdef', 'design')`), null);
      assert.equal(await evaluate(`window.agentApi.designComparePicture('0123456789abcdef', 'other')`), null);
      step('design check: compare_to_design renders the screen and the running page at one size, tells the agent where they differ, shows a card with both pictures and remembers the route');
    } finally {
      await evaluate(`window.agentApi.setPermissionMode('ask')`);
      page.close();
    }
  });

  group('remote', ['terminal'], async () => {
  // ---- Remote machines: saved SSH hosts, a harmless test, and a shell typed into the terminal ----------
    assert.deepEqual(await api('listRemoteMachines'), [], 'No machines are saved at first');
    assert.match(await refused('saveRemoteMachine', { kind: 'ssh', name: 'x', host: '-oProxyCommand=evil' }), /valid/, 'A host that could become an option is refused');
    assert.match(await refused('saveRemoteMachine', { kind: 'ssh', name: 'x', host: 'ok.example.com', port: 70000 }), /port/i);
    const saved = await api('saveRemoteMachine', { kind: 'ssh', name: 'Nothing here', host: '127.0.0.1', port: 1, password: 'must-not-be-stored' });
    assert.equal(saved.length, 1);
    assert.equal(saved[0].password, undefined, 'A password is never kept');
    const tested = await api('testRemoteMachine', saved[0].id);
    assert.equal(tested.ok, false, 'Nothing listens on that port');
    assert.ok(tested.reason.length > 5, 'The test says why it failed');
    assert.match(await refused('testRemoteMachine', 'conn-deadbeef'), /no longer saved/);
    const line = await api('remoteShellLine', saved[0].id);
    assert.match(line, /^ssh .* -- 127\.0\.0\.1$/);
    assert.ok(!line.includes('BatchMode'), 'The interactive shell may ask for a password');
    // The line is typed into the terminal by the user's click; ssh runs there.
    await api('terminalRun', line);
    const shellOutput = async () => { const snap = await evaluate('window.agentApi.terminalSnapshot()'); return snap.tabs[0] ? snap.output[snap.tabs[0].id] ?? '' : ''; };
    await waitFor(async () => /refused|closed|unreachable|resolve|Could not/i.test(await shellOutput()), 'ssh did not run in the terminal', 20000);
    assert.deepEqual(await api('deleteRemoteMachine', saved[0].id), []);
    step('remote: machines are validated and saved without passwords, the test fails clearly, and the shell line runs ssh in the terminal');
  });

  group('remote-chat', ['deep-links'], async () => {
  // ---- A Code chat whose folder is on another machine. A fake `ssh` (first on PATH) runs the remote
  // command with a local shell, so the real argument lists, quoting and spawning are exercised. -------
    const shimDir = mkdtempSync(join(tmpdir(), 'fake-ssh-'));
    // The port-forward process (`-N`) just stays alive: the fake machine is this computer, so the forwarded port is the server's port.
    writeFileSync(join(shimDir, 'ssh'), '#!/bin/sh\ntunnel=0\nwhile [ "$1" != "--" ]; do [ "$1" = "-N" ] && tunnel=1; shift; done\nshift\nshift\n[ "$tunnel" = 1 ] && exec sleep 600\nexec sh -c "$1"\n', { mode: 0o755 });
    const originalPath = process.env.PATH;
    process.env.PATH = `${shimDir}:${originalPath}`;
    const remoteFolder = realpathSync(mkdtempSync(join(tmpdir(), 'remote-folder-')));
    writeFileSync(join(remoteFolder, 'hello.txt'), 'hello from the other machine\n');
    gitRun(remoteFolder, 'init', '-q', '-b', 'main');
    gitRun(remoteFolder, 'add', '.');
    gitRun(remoteFolder, 'commit', '-q', '-m', 'first');
    try {
      const [machine] = await api('saveRemoteMachine', { kind: 'ssh', name: 'Fake box', host: 'fake.example.com', user: 'me' });
      assert.match(await refused('startRemoteChat', machine.id, '/no/such/remote/folder'), /not a folder/, 'A folder that does not exist on the machine is refused');
      assert.match(await refused('startRemoteChat', machine.id, 'relative/path'), /full path/);
      // Saved passwords: the host says whether they can be kept, only SSH machines take one, and nothing is read back.
      const passwordState = await api('remotePasswordState');
      assert.equal(typeof passwordState.available, 'boolean');
      assert.deepEqual(passwordState.saved, [], 'No password was saved');
      assert.match(await refused('saveRemotePassword', machine.id, 'line\nbreak'), /line break/, 'A password ssh could not read as one line is refused');
      assert.match(await refused('saveRemotePassword', 'conn-deadbeef', 'x'), /no longer saved/);
      assert.match(await refused('startRemoteChat', 'conn-deadbeef', remoteFolder), /no longer saved/);
      const started = await api('startRemoteChat', machine.id, remoteFolder);
      assert.deepEqual(started.remote, { machine: 'Fake box', folder: remoteFolder }, 'The chat knows where it works');
      const remoteChat = started.sessionName;
      await evaluate(`window.agentApi.setPermissionMode('act')`);
      toolResults.length = 0;
      script = [
        { tool: 'read_file', args: { path: 'hello.txt' } },
        { tool: 'write_file', args: { path: 'notes/made-there.txt', content: 'written through ssh\n' } },
        { tool: 'run_shell', args: { command: 'pwd && cat notes/made-there.txt' } },
        { tool: 'text_search', args: { query: 'other machine' } },
        { tool: 'file_info', args: { path: 'hello.txt' } },
        'Done on the other machine.',
      ];
      await evaluate(`window.agentApi.sendMessage('work on the remote folder')`);
      await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The remote turn did not end', 90000);
      const told = toolResults.join('\n');
      assert.ok(told.includes('hello from the other machine'), `read_file read the remote file: ${told.slice(0, 300)}`);
      assert.equal(readFileSync(join(remoteFolder, 'notes', 'made-there.txt'), 'utf8'), 'written through ssh\n', 'write_file wrote in the remote folder');
      assert.ok(told.includes(remoteFolder) && told.includes('Tier: ssh'), 'run_shell ran on the machine, in its folder');
      assert.ok(told.includes('hello.txt:1: hello from the other machine'), 'text_search searched the remote folder');
      assert.ok(/hello\.txt \| file \| \d+ bytes/.test(told), 'file_info reads the remote file');
      assert.equal(await evaluate(`document.querySelector('[aria-label="Remote machine"]')?.textContent`), 'Fake box', 'The chat header names the machine');
      // The chat keeps working there after another chat was opened in between.
      await openChat(codeChat);
      assert.equal((await evaluate('window.agentApi.getState()')).remote, undefined, 'A local chat is not remote');
      await openChat(remoteChat);
      assert.deepEqual((await evaluate('window.agentApi.getState()')).remote, { machine: 'Fake box', folder: remoteFolder }, 'The chat reopens on the machine');
      // The Changes pane reads the machine's own Git: the file written there shows up and can be rejected there.
      const remoteChanges = await api('getSessionChanges');
      assert.equal(remoteChanges.source, 'git');
      const madeThere = remoteChanges.files.find(file => file.path === 'notes/made-there.txt');
      assert.ok(madeThere, `Changes must list the file written on the machine: ${JSON.stringify(remoteChanges.files.map(file => file.path))}`);
      assert.equal(madeThere.status, 'added');
      assert.equal(madeThere.after, 'written through ssh\n');
      assert.deepEqual(await api('revertSessionFile', madeThere), { status: 'reverted' });
      assert.equal(existsSync(join(remoteFolder, 'notes', 'made-there.txt')), false, 'Rejecting an added file deletes it on the machine');
      assert.equal((await api('getSessionChanges')).files.some(file => file.path === 'notes/made-there.txt'), false);
      // The file pane opens and saves files on the machine too, with the same conflict rule.
      const remoteHello = join(remoteFolder, 'hello.txt');
      const openedRemote = await api('openEditableFile', remoteHello);
      assert.equal(openedRemote.content, 'hello from the other machine\n');
      assert.equal(openedRemote.readOnlyReason, undefined, 'A file on the machine can be edited');
      assert.equal((await api('saveEditableFile', { filePath: remoteHello, content: 'edited in the pane\n', baseRevision: openedRemote.revision })).status, 'saved');
      assert.equal(readFileSync(remoteHello, 'utf8'), 'edited in the pane\n', 'The save landed on the machine');
      writeFileSync(remoteHello, 'changed meanwhile\n');
      const clash = await api('saveEditableFile', { filePath: remoteHello, content: 'mine\n', baseRevision: openedRemote.revision });
      assert.equal(clash.status, 'conflict');
      assert.equal(readFileSync(remoteHello, 'utf8'), 'changed meanwhile\n', 'A conflict writes nothing');
      assert.match(await refused('openEditableFile', join(tmpdir(), 'not-in-the-remote-folder.txt')), /missing or outside/, 'Files outside the remote folder stay out of reach');
      // Pull requests: Git and the host CLI run on the machine (a fake gh there answers; nothing reaches GitHub).
      writeFileSync(join(shimDir, 'gh'), `#!/bin/sh
case "$1 $2" in
  "auth status") exit 0 ;;
  "pr view") echo '{"number":42,"url":"https://github.com/a/b/pull/42","title":"From the machine","state":"OPEN","isDraft":false,"headRefName":"feat/remote","baseRefName":"main","autoMergeRequest":null}' ;;
  "pr checks") echo '[{"name":"remote-build","bucket":"pass","link":"https://ci/1"}]' ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
      gitRun(remoteFolder, 'remote', 'add', 'origin', 'git@github.com:a/b.git');
      gitRun(remoteFolder, 'checkout', '-q', '-b', 'feat/remote');
      const remotePr = await api('pullRequestStatus');
      assert.equal(remotePr.mode, 'api', `The pull request bar works for a chat on a machine: ${JSON.stringify(remotePr)}`);
      assert.equal(remotePr.hostKind, 'github');
      assert.equal(remotePr.branch, 'feat/remote', 'The branch is read from the machine\'s repository');
      assert.equal(remotePr.pullRequest?.number, 42, 'The pull request is found through the machine\'s own gh');
      assert.match(remotePr.checks.text, /1 check passed|All 1 check/);
      // A dev server for a chat on the machine runs there and its page is forwarded to localhost.
      mkdirSync(join(remoteFolder, '.flexcrew'), { recursive: true });
      writeFileSync(join(remoteFolder, 'remote-server.js'), `require('http').createServer((q, r) => r.end('served from ' + process.cwd())).listen(process.env.PORT, '127.0.0.1', () => console.log('remote-listening-' + process.env.PORT));`);
      writeFileSync(join(remoteFolder, '.flexcrew', 'launch.json'), JSON.stringify({ configurations: [{ name: 'remote-web', command: 'node', args: ['remote-server.js'] }] }));
      // Opening a chat starts it from the mode in Settings, so Act mode is chosen again here.
      await evaluate(`window.agentApi.setPermissionMode('act')`);
      toolResults.length = 0;
      script = [{ tool: 'preview_start', args: { name: 'remote-web' } }, { tool: 'preview_logs', args: { name: 'remote-web' } }, 'Started it on the machine.'];
      await evaluate(`window.agentApi.sendMessage('start the dev server on the machine')`);
      await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The remote preview turn did not end', 60000);
      const remoteStarted = toolResults.find(result => result.includes('is running at http://localhost:'));
      assert.ok(remoteStarted, `preview_start must start the server on the machine: ${toolResults.join(' | ').slice(0, 400)}`);
      const remotePort = /port (\d+), chosen by FlexCrew/.exec(remoteStarted)?.[1];
      assert.ok(remotePort, 'FlexCrew picks the port');
      assert.ok(toolResults.some(result => result.includes(`remote-listening-${remotePort}`)), 'preview_logs shows the server output from the machine');
      assert.equal(await evaluate(`fetch('http://127.0.0.1:${remotePort}/').then(r => r.text())`), `served from ${remoteFolder}`, 'The page is reachable on localhost and is served from the remote folder');
      assert.deepEqual((await evaluate('window.agentApi.listDevServers()')).map(server => [server.name, server.running]), [['remote-web', true]]);
      assert.deepEqual(await evaluate(`window.agentApi.stopDevServer('remote-web')`), [], 'Stop ends the server on the machine');
      // A worktree for a chat on the machine: made there, files land in it, the main folder stays clean, removal asks first.
      gitRun(remoteFolder, 'checkout', '-q', 'main');
      const wtChat = (await api('startRemoteChat', machine.id, remoteFolder)).sessionName;
      assert.equal((await evaluate('window.agentApi.getState()')).worktree.available, true, 'The toggle is offered for a chat on a machine that is in a Git repository');
      const wtState = (await api('enableWorktree')).worktree;
      assert.equal(wtState.enabled, true);
      const wtFolder = join(remoteFolder, '.flexcrew', 'worktrees', wtChat);
      assert.equal(wtState.path, wtFolder, 'The worktree is made on the machine, inside the repository');
      assert.deepEqual((await evaluate('window.agentApi.getState()')).remote, { machine: 'Fake box', folder: wtFolder }, 'The chat now works in the worktree');
      assert.equal(gitRun(remoteFolder, 'branch', '--list', wtState.branch).includes(wtState.branch), true, 'The branch exists in the machine\'s repository');
      await evaluate(`window.agentApi.setPermissionMode('act')`);
      script = [{ tool: 'write_file', args: { path: 'in-worktree.txt', content: 'made in the remote worktree\n' } }, 'Wrote it.'];
      await evaluate(`window.agentApi.sendMessage('write a file')`);
      await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && script.length === 0, 'The worktree turn did not end', 60000);
      assert.equal(readFileSync(join(wtFolder, 'in-worktree.txt'), 'utf8'), 'made in the remote worktree\n', 'The file landed in the worktree on the machine');
      assert.equal(existsSync(join(remoteFolder, 'in-worktree.txt')), false, 'The main folder on the machine is untouched');
      assert.equal((await api('getSessionChanges')).files.some(file => file.path === 'in-worktree.txt'), true, 'Changes measures the worktree against its start commit');
      // The worktree survives a reopen, and the chat finds it again.
      await openChat(codeChat);
      await openChat(wtChat);
      assert.equal((await evaluate('window.agentApi.getState()')).remote.folder, wtFolder, 'The chat reopens in its worktree');
      assert.equal((await evaluate('window.agentApi.getState()')).worktree.enabled, true);
      // Removing it: refused while open, then the work is listed and removed only after exactly that is confirmed.
      assert.match(await refused('cleanupWorktree', wtChat), /Open another chat first/);
      await openChat(codeChat);
      const wtAsked = await api('cleanupWorktree', wtChat);
      assert.equal(wtAsked.status, 'needs-confirmation');
      assert.ok(wtAsked.lines.join('\n').includes('in-worktree.txt'), 'The confirmation lists what would be lost');
      assert.equal(existsSync(wtFolder), true, 'Nothing is removed before confirmation');
      assert.deepEqual(await api('cleanupWorktree', wtChat, wtAsked.work), { status: 'removed', branch: wtState.branch });
      assert.equal(existsSync(wtFolder), false, 'The worktree is gone from the machine');
      assert.equal(gitRun(remoteFolder, 'branch', '--list', wtState.branch), '', 'Its branch is gone too');
      await openChat(wtChat);
      assert.equal((await evaluate('window.agentApi.getState()')).remote.folder, remoteFolder, 'The chat is back on the repository folder');
      await openChat(remoteChat);
      // The Tests pane works for a chat on a machine: the commands are read there and the run happens there.
      writeFileSync(join(remoteFolder, 'package.json'), JSON.stringify({ scripts: { test: `node -e "console.log('TAP version 13\\\\n1..2\\\\nok 1 - adds\\\\nnot ok 2 - divides'); console.log(process.cwd()); process.exit(1)"` } }));
      const remoteOffered = await api('testCommands');
      assert.deepEqual(remoteOffered.commands.map(command => command.name), ['test'], 'The test script of the project on the machine is offered');
      await api('runTests');
      await waitFor(async () => (await api('testRunState')).status === 'failed', 'The test run on the machine did not finish', 30000);
      const remoteRun = await api('testRunState');
      assert.equal(remoteRun.report?.failed, 1, 'The report of the run on the machine was read');
      assert.equal(remoteRun.history.length, 1, 'The run is in the history');
      // The timeline works for a chat on a machine, and "fork from here" makes a worktree there with its own chat on that machine.
      const remoteTimeline = await api('timelineView');
      assert.ok(remoteTimeline.turns.length >= 1, 'The timeline lists the turns of a chat on a machine');
      assert.equal(remoteTimeline.forkProblem, undefined, 'A repository on the machine can be forked');
      const remoteFork = await api('forkFromTurn', remoteTimeline.turns[0].index);
      const forkState = await evaluate('window.agentApi.getState()');
      assert.equal(forkState.sessionName, remoteFork.sessionName, 'The fork is the open chat');
      assert.equal(forkState.remote?.machine, 'Fake box', 'The fork works on the same machine');
      assert.ok(forkState.remote?.folder.includes('.flexcrew/worktrees/'), 'in its own worktree there');
      assert.equal(existsSync(forkState.remote.folder), true, 'The worktree exists on the machine');
      await openChat(remoteChat);
      // A model race works for a chat on a machine: each candidate is a chat there in its own worktree, and the tests run there.
      gitRun(remoteFolder, 'add', 'package.json');
      gitRun(remoteFolder, 'commit', '-q', '-m', 'add tests');
      await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['fixture-chat','fixture-b'],revision:s.revision,makeDefault:true});return true;})()`);
      await setLimits({ maxRunningSessions: 3 });
      await openChat(remoteChat);
      assert.equal((await api('raceOptions')).problem, undefined, 'A race can start from a chat on a machine');
      script = [];
      reply = 'Done by this model.';
      const remoteRace = await api('startRace', { models: ['compatible:fixture-chat', 'compatible:fixture-b'], prompt: 'add a file' });
      assert.equal(remoteRace.group.candidates.length, 2);
      await waitFor(async () => (await activity()).running.length === 0, 'The remote race candidates did not finish', 60000);
      for (const candidate of remoteRace.group.candidates) {
        await openChat(candidate.sessionName);
        const candidateState = await evaluate('window.agentApi.getState()');
        assert.equal(candidateState.remote?.machine, 'Fake box', 'Each candidate works on the same machine');
        assert.ok(candidateState.remote?.folder.includes('.flexcrew/worktrees/'), 'in its own worktree there');
        assert.equal(candidateState.worktree.enabled, true);
      }
      await openChat(remoteChat);
      assert.deepEqual(await api('runRaceTests', remoteRace.group.id), [], 'The tests start in every candidate\'s worktree on the machine');
      await waitFor(async () => (await api('raceReport', remoteRace.group.id)).candidates.every(candidate => !candidate.testsRunning && candidate.tests), 'The tests on the machine did not finish', 60000);
      assert.deepEqual((await api('raceReport', remoteRace.group.id)).candidates.map(candidate => candidate.tests), [{ passed: 1, failed: 1 }, { passed: 1, failed: 1 }], 'Their results are read from the machine');
      // Removing the saved machine does not turn the chat into a local one.
      await api('deleteRemoteMachine', machine.id);
      await openChat(codeChat);
      await openChat(remoteChat);
      assert.equal((await evaluate('window.agentApi.getState()')).remote?.folder, remoteFolder, 'The chat keeps its own copy of the machine');
      await evaluate(`window.agentApi.setPermissionMode('ask')`);
      await openChat(codeChat);
      step('remote chat: a chat started on a saved machine reads, writes, searches and runs commands (and its tests) in the folder there through ssh, local-only tools say so, and it reopens on the machine');
    } finally {
      process.env.PATH = originalPath;
    }
  });

  group('skill-recorder', ['deep-links'], async () => {
  // ---- Record a skill. The screen helper is replaced by a fake program (a script that speaks the helper's
  // JSON-RPC), so what is "on screen" is under the test's control and no real screen is read. ---------
    const helperDir = resolve(desktop, '../../native/desktop-control/bin', process.platform);
    const helperPath = join(helperDir, process.platform === 'win32' ? 'flexcrew-desktop-helper.exe' : 'flexcrew-desktop-helper');
    if (existsSync(helperPath)) { step('skill-recorder: skipped, a real screen helper is built here and is not replaced'); return; }
    const focusFile = join(home, 'fake-focus.json');
    const png = nativeImage.createFromBitmap(Buffer.alloc(8 * 8 * 4, 200), { width: 8, height: 8 }).toPNG().toString('base64');
    mkdirSync(helperDir, { recursive: true });
    writeFileSync(helperPath, `#!/usr/bin/env node
const fs = require('fs');
require('readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method } = JSON.parse(line);
  let result = {};
  if (method === 'get_capabilities') result = { permissions: { platform: 'darwin', screenRecording: 'granted', accessibility: 'granted' } };
  if (method === 'list_windows') result = JSON.parse(fs.readFileSync(${JSON.stringify(focusFile)}, 'utf8'));
  if (method === 'capture') result = { mimeType: 'image/png', dataBase64: ${JSON.stringify(png)}, imageWidth: 8, imageHeight: 8, logicalBounds: { x: 0, y: 0, width: 8, height: 8 }, scaleFactor: 1 };
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
});
`, { mode: 0o755 });
    const focus = (appName, appId, title) => writeFileSync(focusFile, JSON.stringify([
      { windowId: `${appId}-1`, pid: 1, appName, appId, title, bounds: { x: 0, y: 0, width: 8, height: 8 }, displayId: '1', isFocused: true, isMinimized: false },
    ]));
    const indicatorOpen = () => BrowserWindow.getAllWindows().some(w => !w.isDestroyed() && w.getTitle() === 'FlexCrew skill recording');
    const skillsDir = join(home, 'skills');
    const draft = '---\nname: weekly-report\ndescription: Builds the weekly report from the budget sheet.\n---\n# Weekly report\n1. Open the budget sheet in Sheets.\n2. Copy the totals.\n3. Check they match.';
    try {
      focus('Sheets', 'com.example.sheets', 'Budget 2026');
      assert.equal((await api('skillRecorderState')).phase, 'idle');
      assert.deepEqual(await api('skillRecorderStart'), { ok: true });
      assert.match((await api('skillRecorderStart')).message, /already/, 'A second recording cannot start');
      assert.ok(indicatorOpen(), 'A visible indicator shows while recording');
      await waitFor(async () => (await api('skillRecorderState')).frames >= 1, 'No screenshot was taken', 10000);
      assert.equal((await api('skillRecorderState')).currentApp, 'Sheets');
      assert.equal(await api('skillRecorderNarrate', 'I copy the totals into the report'), true);
      // A password manager and a sign-in page are in front: nothing about them is kept.
      const framesBefore = (await api('skillRecorderState')).frames;
      focus('1Password', 'com.1password.1password', 'Vault');
      await waitFor(async () => (await api('skillRecorderState')).currentApp === null, 'A protected app was not recognised', 10000);
      focus('Safari', 'com.apple.safari', 'Sign in to your bank');
      await sleep(1800);
      assert.equal((await api('skillRecorderState')).frames, framesBefore, 'No screenshot of a protected or sign-in window');
      assert.equal((await api('skillRecorderState')).currentApp, null);
      // Done: the model writes the draft; nothing is saved yet and the capture is gone.
      sideReplies.push(draft);
      const result = await api('skillRecorderStop');
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.draft.name, 'weekly-report');
      assert.ok(!indicatorOpen(), 'The indicator is gone once the recording ends');
      assert.equal((await api('skillRecorderState')).phase, 'idle');
      assert.ok(!existsSync(skillsDir) || readdirSync(skillsDir).filter(n => n === 'weekly-report').length === 0, 'Nothing is saved before Save');
      assert.match(JSON.stringify(await api('skillRecorderSave', '../evil', draft)), /"invalid"/, 'A bad name is refused');
      const saved = await api('skillRecorderSave', 'weekly-report', result.draft.content);
      assert.equal(saved.saved, true, JSON.stringify(saved));
      assert.match(readFileSync(join(skillsDir, 'weekly-report', 'SKILL.md'), 'utf8'), /Copy the totals/);
      assert.equal((await api('skillRecorderSave', 'weekly-report', result.draft.content)).reason, 'exists', 'An existing skill is never replaced');
      // Cancel drops the recording without asking the model.
      sideReplies.push('SHOULD NOT BE USED');
      assert.deepEqual(await api('skillRecorderStart'), { ok: true });
      await api('skillRecorderCancel');
      assert.ok(!indicatorOpen());
      assert.equal((await api('skillRecorderState')).phase, 'idle');
      assert.equal(sideReplies.pop(), 'SHOULD NOT BE USED', 'Cancel did not use the model');
      // The dialog opens from the command palette and offers the recording.
      await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true }))`);
      await waitFor(async () => evaluate(`!!document.querySelector('[cmdk-input], input[placeholder*="earch"]')`), 'The palette did not open');
      await evaluate(`(() => { const input = document.querySelector('[cmdk-input], input[placeholder*="earch"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, 'Record a skill'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      await sleep(300);
      assert.ok(await clickButton('Record a skill…') || await evaluate(`(() => { const el = [...document.querySelectorAll('[cmdk-item], [role="option"]')].find(e => e.textContent.includes('Record a skill')); el?.click(); return !!el; })()`), 'The palette lists Record a skill');
      await waitFor(async () => evaluate(`!!document.querySelector('[aria-label="Record a skill"]')`), 'The Record a skill dialog did not open');
      await waitFor(async () => evaluate(`document.body.innerText.includes('Start recording')`), 'The dialog offers Start recording');
      await shot('skill-recorder-dialog');
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await waitFor(async () => evaluate(`!document.querySelector('[aria-label="Record a skill"]')`), 'The dialog did not close');
    } finally {
      await api('skillRecorderCancel').catch(() => {});
      rmSync(helperPath, { force: true });
    }
    step('skill-recorder: a recording shows an indicator, keeps protected and sign-in windows out, drafts without saving, deletes the capture, saves only on Save and never overwrites');
  });

  group('voice-tasks', ['parallel'], async () => {
  // ---- run_flexcrew_task "in a new chat": the call's chat stays open and the new chat works in the background ----
    const voiceTask = (task, options) => evaluate(`window.agentApi.runVoiceAgentTask(${JSON.stringify(task)}, ${JSON.stringify(options)})`).then(JSON.parse);
    await openChat(codeChat);
    await idle();
    const callChat = (await evaluate('window.agentApi.getState()')).sessionName;
    const chatsBefore = (await evaluate('window.agentApi.listSessions()')).map(chat => chat.name);
    script = ['Done in the new chat.'];
    const started = await voiceTask('summarise the project', { newSession: true });
    assert.equal(started.ok, true, JSON.stringify(started));
    assert.match(started.result, /new chat/i);
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, callChat, 'The call stays in its own chat');
    const created = (await evaluate('window.agentApi.listSessions()')).map(chat => chat.name).filter(name => !chatsBefore.includes(name));
    assert.equal(created.length, 1, 'One new chat was made');
    const [newChat] = created;
    await waitFor(async () => (await activity()).finished.includes(newChat), 'The new chat did not finish in the background', 30000);
    await openChat(newChat);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Done in the new chat.')), 'The new chat did not hold the answer');
    const newState = await evaluate('window.agentApi.getState()');
    assert.ok(newState.messages.some(m => m.content === 'summarise the project'), 'The spoken task went in as a normal message of the new chat');
    await openChat(callChat);
    assert.ok(!(await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('summarise the project')), 'The call chat did not receive the task');
    step('voice-tasks: a task spoken "in a new chat" works there in the background while the call stays in its chat');

    // Anything but a plain { newSession: true } uses the current chat.
    script = ['Answered here.'];
    const here = await voiceTask('answer in this chat', { newSession: 'yes' });
    assert.equal(here.ok, true, JSON.stringify(here));
    assert.ok((await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Answered here.')));

    // Not from a chat kind that cannot work in the background.
    await api('setMode', 'design');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'design', 'Design did not open');
    const refusedDesign = await voiceTask('new chat please', { newSession: true });
    assert.equal(refusedDesign.ok, false);
    assert.match(refusedDesign.error, /Code, Cowork or Chat/);
    await api('setMode', 'build');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'build', 'Code did not open');
    await openChat(callChat);

    // The running-chat cap.
    await setLimits({ maxRunningSessions: 1 });
    script = [{ hold: 'held' }];
    void evaluate(`window.agentApi.sendMessage('occupy the slot')`);
    await waitFor(async () => (await activity()).running.includes(callChat), 'The call chat did not start working');
    await sleep(200);
    const capped = await voiceTask('one chat too many', { newSession: true });
    assert.equal(capped.ok, false);
    assert.match(capped.error, /Too many/);
    assert.equal((await evaluate('window.agentApi.listSessions()')).length, chatsBefore.length + 1, 'No chat was made over the cap');
    releaseHeld();
    await idle();
    await setLimits({ maxRunningSessions: 8 });
    step('voice-tasks: only a plain true starts a new chat, other chat kinds and the running-chat cap say why not');
  });

  group('side-chat', ['deep-links'], async () => {
  // ---- Side Chat with attached files: staged for the main chat, validated by the host, shown in the side transcript ----
    const state = await evaluate('window.agentApi.getState()');
    const chat = state.sessionName;
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const staged = await api('stageAttachmentBlobs', chat, [
      { name: 'note.txt', mimeType: 'text/plain', data: Buffer.from('side chat note SECRET-42').toString('base64') },
      { name: 'pic.png', mimeType: 'image/png', data: png },
    ]);
    assert.equal(staged.length, 2, 'Both files are staged for the main chat');
    // The panel offers the attach button and shows no chips yet.
    await evaluate(`document.querySelector('button[aria-label="Side Chat"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('#side-chat-panel button[aria-label="Attach files or images"]')`), 'The Side Chat panel has no attach button');
    step('side chat: the panel offers an attach button');
    await evaluate(`window.__sideEvents = []; window.__stopSide = window.agentApi.onSideChatUpdate(event => window.__sideEvents.push(event)); true`);
    const sideRequest = extra => ({ id: 'side-tab-1', sessionName: chat, projectRoot: state.projectRoot, text: '', ...extra });
    // Files that were never staged for this chat are refused and nothing is sent.
    userPrompts.length = 0;
    const stranger = { id: 'zz', kind: 'file', name: 'passwd', path: '/etc/passwd', mimeType: 'text/plain', size: 10 };
    const strangerError = await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ text: 'read it', attachments: [stranger] }))}).then(() => null, e => e.message)`);
    assert.ok(strangerError, 'An attachment the chat never staged is refused');
    assert.equal(userPrompts.length, 0, 'A refused side message never reaches the model');
    // Nothing typed and nothing attached is refused too.
    assert.ok(await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ text: '  ' }))}).then(() => null, e => e.message)`), 'An empty message is refused');
    // Staged files go out with the question (and alone, with no text).
    reply = 'I can see them.';
    await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ text: 'what is in these?', attachments: staged }))})`);
    const events = await evaluate('window.__sideEvents');
    const sentUser = events.find(event => event.type === 'message' && event.message.role === 'user');
    assert.equal(sentUser?.message.attachments?.length, 2, 'The side transcript shows both attachments on the question');
    // As in the main chat, an image goes to the model inside the message; other files are read by the agent from its store.
    assert.ok(userPrompts.at(-1).includes('image_url') && userPrompts.at(-1).includes('what is in these?'), 'The model was given the question and the image');
    assert.ok(events.some(event => event.type === 'message' && event.message.role === 'assistant' && String(event.message.content).includes('I can see them.')), 'The side reply arrives');
    step('side chat: the question and its attachments show in the side transcript and the image reaches the model; unstaged files and empty messages are refused');
    // It is a side branch: the main conversation did not get the message.
    const main = await evaluate('window.agentApi.getState()');
    assert.ok(!JSON.stringify(main.messages ?? []).includes('what is in these?'), 'The side question is not in the main history');
    // The side agent knows what "the main chat" is: asked to send something there, it leaves a note in that chat, no questions asked.
    reply = 'Done.';
    script = [{ tool: 'send_session_message', args: { session: 'main', message: 'Hi from the side chat' } }, 'Sent it to the main chat.'];
    await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ id: 'side-tab-2', text: 'Send Hi to main chat' }))})`);
    const noted = await evaluate('window.agentApi.getState()');
    assert.ok((noted.sessionNotes?.notes ?? []).some(note => note.text === 'Hi from the side chat' && note.fromTitle === 'Side chat'), `The main chat did not get the note: ${JSON.stringify(noted.sessionNotes)}`);
    assert.ok(userPrompts.some(prompt => prompt.includes('send_session_message') && prompt.includes('the main chat')), 'The first side turn tells the agent what the main chat is');
    assert.ok(!JSON.stringify(noted.messages ?? []).includes('Hi from the side chat'), 'The note is a banner, not a message in the main history');
    step('side chat: asked to send something to the main chat, the agent leaves a note there without asking which chat');
    await evaluate(`window.agentApi.discardSideChat('side-tab-2'); true`);
    // "Use in main chat": a reply from the side panel is put in the main box and never sent.
    await evaluate(`window.__stopSide?.(); window.agentApi.discardSideChat('side-tab-1'); true`);
    const mainBox = () => evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"]):not(#side-chat-panel textarea)')?.value ?? null`);
    reply = 'Idea from the side: use a queue.';
    await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'give me an idea'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').disabled`), 'The side chat Send button stayed disabled');
    await evaluate(`document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').click()`);
    await waitFor(() => evaluate(`!!document.querySelector('#side-chat-panel button[aria-label="Use in main chat"]')`), 'The side reply has no Use in main chat button');
    // Without times: a restored message that was saved without one gets the time of each read.
    const mainHistory = async () => JSON.stringify(((await evaluate('window.agentApi.getState()')).messages ?? []).map(({ timestamp, ...message }) => message));
    const historyBefore = await mainHistory();
    await evaluate(`document.querySelector('#side-chat-panel button[aria-label="Use in main chat"]').click()`);
    await waitFor(async () => (await mainBox()) === 'Idea from the side: use a queue.', `The reply was not put in the main box: ${await mainBox()}`);
    assert.equal(await mainHistory(), historyBefore, 'Nothing was sent to the main chat');
    step('side chat: Use in main chat puts a reply in the main message box and sends nothing');
    // "Send to main chat" under a reply: the main chat gets it as a new message and starts on it.
    const mainHas = text => evaluate('window.agentApi.getState()').then(s => (s.messages ?? []).some(m => m.role === 'user' && String(m.content).includes(text)));
    const sendReplyButton = `[...document.querySelectorAll('#side-chat-panel button')].find(b => !b.closest('form') && b.textContent.trim() === 'Send to main chat')`;
    reply = 'Main chat took the idea.';
    await evaluate(`${sendReplyButton}.click()`);
    await waitFor(() => mainHas('Idea from the side: use a queue.'), 'Send to main chat did not send the reply to the main chat');
    await idle();
    assert.ok((await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Main chat took the idea.')), 'The main chat answered the handed-over message');
    assert.ok(await evaluate(`[...document.querySelectorAll('#side-chat-panel button')].some(b => b.textContent.trim() === 'Sent to main chat' && b.disabled)`), 'The button says it was sent');
    step('side chat: Send to main chat under a reply sends it to the main chat, which starts on it');
    // The draft in the side box can be handed over too, instead of asked on the side.
    reply = 'Main chat did the task.';
    await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'rename the helper please'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').disabled`), 'The side box offers no Send to main chat');
    await evaluate(`document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').click()`);
    await waitFor(() => mainHas('rename the helper please'), 'The side draft did not reach the main chat');
    await idle();
    assert.equal(await evaluate(`document.querySelector('#side-chat-panel textarea').value`), '', 'The side box is cleared once it was handed over');
    step('side chat: the draft in the side box can be sent to the main chat instead');
    // A command is not handed over: it would act on the main chat. The reason is shown and the draft stays.
    const countBeforeCommand = ((await evaluate('window.agentApi.getState()')).messages ?? []).length;
    await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '/clear'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').disabled`), 'The side box offers no Send draft to main chat for the command check');
    await evaluate(`document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').click()`);
    await waitFor(() => evaluate(`[...document.querySelectorAll('#side-chat-panel [role="alert"]')].some(a => a.textContent.includes('Commands run in the chat'))`), 'A command handed over was not refused with a reason');
    assert.equal(await evaluate(`document.querySelector('#side-chat-panel textarea').value`), '/clear', 'A refused draft stays in the box');
    const afterCommand = (await evaluate('window.agentApi.getState()')).messages ?? [];
    assert.ok(afterCommand.length >= countBeforeCommand && !afterCommand.some(m => m.role === 'user' && String(m.content).trim() === '/clear'), 'The command did not act on the main chat');
    await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, ''); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    step('side chat: a command is never handed to the main chat; the reason shows and the draft stays');
    // A task the side agent suggests shows a card whose button hands it to the main chat; nothing runs until it is clicked.
    script = [{ tool: 'suggest_task', args: { title: 'Add tests', prompt: 'Write tests for the queue helper' } }, 'I suggested it.'];
    await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'what should main do next?'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').disabled`), 'The side chat Send button stayed disabled for the task');
    await evaluate(`document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').click()`);
    const cardButton = `[...document.querySelectorAll('#side-chat-panel section[aria-label="Suggested task"] button')].find(b => b.textContent.trim() === 'Send to main chat')`;
    await waitFor(() => evaluate(`!!${cardButton}`), 'The suggested task card in Side Chat offers no Send to main chat');
    assert.equal(await mainHas('Write tests for the queue helper'), false, 'A suggested task runs nowhere until the user clicks');
    reply = 'Main chat wrote the tests.';
    await evaluate(`${cardButton}.click()`);
    await waitFor(() => mainHas('Write tests for the queue helper'), 'The suggested task did not reach the main chat');
    await idle();
    assert.ok(await evaluate(`document.querySelector('#side-chat-panel section[aria-label="Suggested task"]').textContent.includes('Sent to the main chat')`), 'The card says where the task went');
    step('side chat: a task the side agent suggests is handed to the main chat with one click');
    await evaluate(`document.querySelector('button[aria-label="Close side chat"]')?.click(); true`);
  });

  group('crew', ['deep-links'], async () => {
  // ---- The Desktop Crew with several chats: the oldest approval it may answer is shown, the rest is counted,
  // a chat that finishes becomes a notice, and the Crew's route can answer a background chat's approval ----
    const presence = () => evaluate('window.agentApi.getVoicePresence()');
    // The Crew window's route, called the way its window would (same checks), without opening that window.
    const crewResolve = (id, choice) => {
      const handler = ipcMain._invokeHandlers?.get('crew:resolve-approval');
      assert.ok(handler, 'crew:resolve-approval is registered');
      return Promise.resolve().then(() => handler({ sender: win.webContents, senderFrame: win.webContents.mainFrame }, id, choice));
    };
    // Earlier groups leave chats marked finished; opening them clears the marks so only this group's chats count.
    for (const name of (await activity()).finished) await openChat(name);
    await openChat(codeChat);
    await idle();
    // Earlier groups may have left Act mode as the default; these chats must ask before running a command.
    const askMode = () => evaluate(`window.agentApi.setPermissionMode('ask')`);
    await askMode();
    const chatOne = (await evaluate('window.agentApi.getState()')).sessionName;
    script = [
      { tool: 'run_shell', args: { command: 'echo crew-test-one' } },
      { tool: 'run_shell', args: { command: 'echo crew-test-two' } },
      'First chat finished.',
      'Second chat finished.',
    ];
    void evaluate(`window.agentApi.sendMessage('run the first command')`);
    await waitFor(() => evaluate(`document.body.innerText.includes('crew-test-one')`), 'The first chat did not ask for approval');
    assert.ok((await api('newSession', 'build', { keepWorkspace: true })).sessionName !== chatOne);
    await askMode();
    void evaluate(`window.agentApi.sendMessage('run the second command')`);
    await waitFor(() => evaluate(`document.body.innerText.includes('crew-test-two')`), 'The second chat did not ask for approval');
    await api('newSession', 'build', { keepWorkspace: true });
    await askMode();
    await waitFor(async () => (await presence()).chats.waiting === 2, 'The Crew did not count two waiting chats');
    let seen = await presence();
    assert.equal(seen.chats.running, 2, 'Both chats are working');
    assert.equal(seen.moreApprovals, 1, 'One approval is shown, the other is only counted');
    assert.equal(seen.pendingApproval.crewCanAnswer, true);
    assert.equal(seen.pendingApproval.chat, 'run the first command', 'The oldest approval (the first chat\'s) is the one shown, and the Crew says which chat it is in');
    assert.match(seen.pendingApproval.details, /crew-test-one/);
    step('crew: with two waiting chats the oldest answerable approval is shown with its chat, the other is counted');

    // It cannot be answered before the Crew has shown it for a moment; then the route answers the other chat's approval.
    assert.match(await crewResolve(seen.pendingApproval.id, 'once').then(() => '', e => e.message), /read the request/);
    await sleep(900);
    assert.match(await crewResolve(seen.pendingApproval.id, 'always').then(() => '', e => e.message), /allow once or deny/);
    assert.equal(await crewResolve(seen.pendingApproval.id, 'once'), true);
    await waitFor(async () => (await presence()).chats.waiting === 1, 'The answered chat still counts as waiting');
    seen = await presence();
    assert.equal(seen.moreApprovals, 0);
    assert.match(seen.pendingApproval.details, /crew-test-two/, 'The next oldest approval is shown now');
    await waitFor(async () => /finished/.test((await presence()).notice ?? ''), 'The Crew did not say the first chat finished', 20000).catch(async error => { console.log('presence', JSON.stringify(await presence()), JSON.stringify(await activity()), JSON.stringify(await evaluate('window.agentApi.getSettings().then(s => ({a: s.preferences.crewAnnounceChats, v: s.preferences.voiceAnnounceChats}))'))); throw error; });
    assert.ok((await presence()).notice.includes('run the first command'), 'The notice names the chat');
    assert.ok((await activity()).finished.includes(chatOne), 'The finished chat is listed for the user');
    step('crew: the Crew answers a background chat\'s approval through its own checked route, then shows the next one and says the first chat finished');

    // Deny is allowed at once; a stale id never reaches a chat.
    const second = (await presence()).pendingApproval;
    assert.match(await crewResolve('no-such-approval', 'deny').then(() => '', e => e.message), /no longer waiting/);
    assert.equal(await crewResolve(second.id, 'deny'), true);
    await waitFor(async () => (await presence()).chats.waiting === 0, 'The denied approval is still waiting');
    await waitFor(async () => (await activity()).running.length === 0, 'The second chat did not end after the denial', 20000);
    step('crew: a stale approval id is refused and deny ends the second chat\'s wait');
    // Leave no "finished" marks behind for the groups after this one.
    await idle();
    for (const name of (await activity()).finished) await openChat(name);
    await openChat(codeChat);
  });

  group('tests-pane', ['timeline'], async () => {
  // ---- Tests pane: the user runs the project's tests, sees the failures, asks for a fix ---------------
    await openChat(keptChat);
    const testRoot = (await evaluate('window.agentApi.getState()')).projectRoot;
    const fixtureFiles = ['tests-pane-tap.js', 'package.json'].map(name => join(testRoot, name));
    const hadPackage = existsSync(join(testRoot, 'package.json'));
    assert.equal(hadPackage, false, 'This check writes its own package.json');
    writeFileSync(join(testRoot, 'tests-pane-tap.js'), `console.log('TAP version 13\\n1..2\\nok 1 - adds\\nnot ok 2 - divides\\n  ---\\n  message: expected 2 to equal 1\\n  at: src/math.test.js:8:5\\n  ...'); process.exit(1);`);
    writeFileSync(join(testRoot, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { test: 'node tests-pane-tap.js' } }));
    try {
      await setDock(['tests']);
      await openChat(forked.sessionName);
      await openChat(keptChat);
      await waitFor(() => docked('Tests'), 'The Tests pane did not dock');
      const pane = () => `document.querySelector('aside[aria-label="Docked panes"] section[aria-label="Tests"]')`;
      await waitFor(() => evaluate(`${pane()}.innerText.includes('npm run test')`), 'The pane did not offer the project\'s test command');
      assert.ok(await evaluate(`${pane()}.innerText.includes('No tests run yet')`), 'Before a run the pane says so');
      assert.equal(await evaluate(`[...${pane()}.querySelectorAll('button')].some(b => b.textContent.trim() === 'Run tests')`), true);
      await evaluate(`[...${pane()}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Run tests').click()`);
      await waitFor(() => evaluate(`${pane()}.querySelector('article[aria-label="Failed test"]')?.innerText.includes('divides') ?? false`), 'The failed test did not appear in the pane', 30000);
      const status = await evaluate(`${pane()}.querySelector('[aria-label="Test status"]').innerText`);
      assert.match(status, /Failed/);
      assert.match(status, /1 failed, 1 passed/);
      assert.ok(await evaluate(`${pane()}.querySelector('article[aria-label="Failed test"]').innerText.includes('src/math.test.js:8')`), 'The failure shows its file and line');
      await shot('tests-pane');
      // "Fix this one" sends an ordinary message through the chat's queue.
      script = ['Looking at it.'];
      await evaluate(`[...${pane()}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Fix this one').click()`);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => m.role === 'user' && String(m.content).includes('divides')), 'Fix this one did not send a message to the chat');
      await idle();
      // The run belongs to its chat: another chat sees nothing of it, and it cannot start there.
      await openChat(forked.sessionName);
      assert.equal((await evaluate('window.agentApi.testRunState()')).status, 'idle', 'Another chat must not see this run');
      await evaluate(`window.agentApi.newSession('chat')`);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'A plain chat did not open');
      assert.ok(await evaluate(`window.agentApi.runTests().then(() => false, e => /Code chats/.test(e.message))`), 'A chat that is not a Code chat cannot run tests');
      assert.ok(await evaluate(`window.agentApi.runTests(5).then(() => false, e => /Invalid test name|Open|Code/.test(e.message))`));
      await openChat(keptChat);
      assert.equal((await evaluate('window.agentApi.testRunState()')).status, 'failed', 'Coming back shows the last run');
      step('tests pane: run the project tests from the pane, see the failed test with file and line, fix it through the chat, and the run stays with its chat');
    } finally {
      for (const file of fixtureFiles) rmSync(file, { force: true });
      await setDock([]);
    }
  });

  group('pop-out', ['timeline'], async () => {
  // ---- Pop-out panes: Plan, Tasks and Chat in a window of their own, drawn by this window ------------
    const popoutOf = () => BrowserWindow.getAllWindows().find(window => !window.isDestroyed() && window.webContents.getURL().includes('popout.html'));
    // executeJavaScript on a window that is still navigating can wait forever, so every call is bounded.
    const inPopout = code => Promise.race([popoutOf().webContents.executeJavaScript(code), sleep(3000).then(() => { throw new Error('popout did not answer'); })]);
    await setDock(['plan']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Plan'), 'The Plan pane did not dock for the pop-out check');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out plan"]').click()`);
    await waitFor(async () => !!popoutOf() && await inPopout(`!!document.querySelector('section[aria-label="Plan"]')`).catch(() => false), 'The Plan did not appear in its own window', 20000);
    await waitFor(async () => !(await dockExists()), 'A popped-out pane must leave the dock');
    const planBox = await inPopout(`(() => { const el = document.querySelector('section[aria-label="Plan"]'); const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(el).display, bg: getComputedStyle(el).backgroundColor, text: el.textContent }; })()`);
    assert.ok(planBox.w > 250 && planBox.h > 250 && planBox.display === 'flex', 'The popped-out pane has a real size and its styles');
    assert.notEqual(planBox.bg, 'rgba(0, 0, 0, 0)', 'The theme reached the window');
    assert.ok(planBox.text.includes('No active plan'), 'The pane shows the chat\'s plan');
    // The window is not a trusted renderer: its own preload copy cannot call the app.
    const popoutCall = await inPopout(`(() => { const api = window.agentApi; if (!api?.getState) return Promise.resolve('no-api'); return Promise.race([api.getState().then(() => 'allowed', () => 'refused'), new Promise(resolve => setTimeout(() => resolve('no-answer'), 1500))]); })()`);
    assert.equal(popoutCall, 'no-api', 'The popped-out window has no copy of the app API at all (it gets an empty preload, not the parent\'s)');
    // Put it back.
    // The click closes the window it runs in, so its result never comes back.
    await inPopout(`document.querySelector('button[aria-label="Dock plan back"]').click()`).catch(() => undefined);
    await waitFor(async () => !popoutOf() && await docked('Plan'), 'Dock back did not return the pane to the dock', 20000);
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close plan"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the Plan must remove the dock');
    // The terminal in its own window: the shell is the same one, output reaches the new window, and it measures itself there.
    await setDock(['terminal']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Terminal'), 'The Terminal pane did not dock for the pop-out check');
    const popTab = await api('terminalOpen', 80, 24);
    await api('terminalInput', popTab.id, 'echo before-popout-marker\r');
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [data-terminal-tab]')?.textContent.includes('before-popout-marker') ?? false`), 'The docked terminal did not show the shell output');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out terminal"]').click()`);
    await waitFor(async () => !!popoutOf() && await inPopout(`document.querySelector('[data-terminal-tab]')?.textContent.includes('before-popout-marker') ?? false`).catch(() => false), 'The terminal did not appear in its own window with what the shell printed before', 20000);
    assert.equal(await evaluate(`!!document.querySelector('section[aria-label="Terminal"]')`), false, 'A popped-out terminal is not also a drawer under the chat');
    await api('terminalInput', popTab.id, 'echo after-popout-marker\r');
    await waitFor(() => inPopout(`document.querySelector('[data-terminal-tab]')?.textContent.includes('after-popout-marker') ?? false`), 'New shell output did not reach the terminal in its own window', 20000);
    const termBox = await inPopout(`(() => { const el = document.querySelector('[data-terminal-tab] .xterm-screen'); const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
    assert.ok(termBox.w > 200 && termBox.h > 100, `The terminal in its own window measured itself (${JSON.stringify(termBox)})`);
    // Typing in the window reaches the shell (xterm's own textarea, in that window's document).
    await inPopout(`(() => { const area = document.querySelector('[data-terminal-tab] textarea'); area.focus(); return true; })()`);
    popoutOf().webContents.focus();
    for (const character of 'echo typed-in-popout') popoutOf().webContents.sendInputEvent({ type: 'char', keyCode: character });
    popoutOf().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
    popoutOf().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
    await waitFor(() => inPopout(`(document.querySelector('[data-terminal-tab]')?.textContent.match(/typed-in-popout/g) ?? []).length >= 2`), 'Typing in the terminal window did not reach the shell', 20000);
    await inPopout(`document.querySelector('button[aria-label="Dock terminal back"]').click()`).catch(() => undefined);
    await waitFor(async () => !popoutOf() && await docked('Terminal'), 'Dock back did not return the terminal to the dock', 20000);
    await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Docked panes"] [data-terminal-tab]')?.textContent.includes('after-popout-marker') ?? false`), 'The terminal in the dock lost what the shell printed');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close terminal pane"]').click()`);
    await waitFor(async () => !(await dockExists()), 'Closing the Terminal must remove the dock');
    step('pop-out: the terminal moves to its own window with its shell, keeps printing, takes typing and comes back');

    // A file in its own window: Monaco draws and edits there.
    await setDock(['files']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('File'), 'The File pane did not dock for the pop-out check');
    assert.equal(await evaluate(`(() => { const button = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim().endsWith('Open') && !b.closest('aside[aria-label="Docked panes"]')).at(-1); button?.click(); return !!button; })()`), true, 'A chat card opens a file');
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] .monaco-editor .view-line')`), 'The docked file did not show its text');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out file"]').click()`);
    await waitFor(async () => !!popoutOf() && await inPopout(`Array.from(document.querySelectorAll('.monaco-editor .view-line')).some(line => line.textContent.trim().length > 0)`).catch(() => false), 'The file did not appear in its own window with its text', 25000);
    const editorBox = await inPopout(`(() => { const el = document.querySelector('.monaco-editor'); const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
    assert.ok(editorBox.w > 250 && editorBox.h > 150, `The editor in its own window has a real size (${JSON.stringify(editorBox)})`);
    // Monaco's own stylesheet reached the window: the editor has its line height and a visible gutter.
    assert.ok(await inPopout(`(() => { const line = document.querySelector('.monaco-editor .view-line'); return line && getComputedStyle(line).position === 'absolute'; })()`), 'Monaco\'s styles are applied in its own window');
    // Styles added to the main window after the window opened (Monaco's own) are copied too.
    await evaluate(`(() => { const style = document.createElement('style'); style.id = 'late-style-probe'; style.textContent = '.late-probe { color: rgb(1, 2, 3); }'; document.head.appendChild(style); })()`);
    await waitFor(() => inPopout(`!!document.getElementById('late-style-probe')`), 'A style added later did not reach the window');
    await evaluate(`document.getElementById('late-style-probe').textContent = '.late-probe { color: rgb(4, 5, 6); }'`);
    await waitFor(() => inPopout(`document.getElementById('late-style-probe').textContent.includes('rgb(4, 5, 6)')`), 'A style that changed was not copied again');
    await evaluate(`document.getElementById('late-style-probe').remove()`);
    await waitFor(() => inPopout(`!document.getElementById('late-style-probe')`), 'A removed style stayed in the window');
    await shot('popout-file');
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"] .monaco-editor')`), false, 'A popped-out file is not also a dialog');
    await inPopout(`document.querySelector('button[aria-label="Dock file back"]').click()`).catch(() => undefined);
    await waitFor(async () => !popoutOf() && await docked('File'), 'Dock back did not return the file to the dock', 20000);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] .monaco-editor .view-line')`), 'The file lost its text after docking back');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close file"], aside[aria-label="Docked panes"] [role="tab"] + button').click()`).catch(() => undefined);
    await setDock([]);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    step('pop-out: a file moves to its own window where Monaco draws it with its styles, and comes back');

    // Changes (a Monaco diff) in its own window.
    await setDock(['changes']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Changes'), 'The Changes pane did not dock for the pop-out check');
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] nav[aria-label="Changed files"] button')`), 'The docked Changes pane did not list files');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out changes"]').click()`);
    await waitFor(async () => !!popoutOf() && await inPopout(`!!document.querySelector('nav[aria-label="Changed files"] button') && !!document.querySelector('.monaco-diff-editor .view-line')`).catch(() => false), 'The changes did not appear in their own window with a diff', 25000);
    assert.equal(await evaluate(`!!document.querySelector('[role="dialog"][aria-label="Changes"]')`), false, 'A popped-out pane is not also a dialog');
    await inPopout(`document.querySelector('button[aria-label="Dock changes back"]').click()`).catch(() => undefined);
    await waitFor(async () => !popoutOf() && await docked('Changes'), 'Dock back did not return the changes to the dock', 20000);
    await setDock([]);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    step('pop-out: the changes (a Monaco diff) move to their own window and back');

    // Two panes can each have a window at the same time, and each window shows only its pane.
    const popoutsOf = () => BrowserWindow.getAllWindows().filter(window => !window.isDestroyed() && window.webContents.getURL().includes('popout.html'));
    const inWindowOf = (window, code) => Promise.race([window.webContents.executeJavaScript(code), sleep(3000).then(() => { throw new Error('popout did not answer'); })]);
    await setDock(['plan', 'tasks']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => docked('Plan'), 'Plan and Tasks did not dock for the two-window check');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out plan"]').click()`);
    await waitFor(async () => popoutsOf().length === 1, 'The first window did not open', 20000);
    await waitFor(() => docked('Tasks'), 'Tasks did not come to the front of the dock');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out tasks"]').click()`);
    await waitFor(async () => popoutsOf().length === 2, 'The second window did not open', 20000);
    await waitFor(async () => {
      const labels = await Promise.all(popoutsOf().map(window => inWindowOf(window, `document.querySelector('section[aria-label]')?.getAttribute('aria-label') ?? null`).catch(() => null)));
      return labels.slice().sort().join() === 'Plan,Tasks';
    }, 'Each window must show its own pane', 20000);
    await waitFor(async () => !(await dockExists()), 'With both panes popped out the dock is gone');
    for (const window of popoutsOf()) window.close();
    await waitFor(() => popoutsOf().length === 0, 'The two windows did not close');
    assert.equal(await dockExists(), false, 'Closed windows do not bring their panes back');
    // A chat popped out still sends: events work in the other window's document.
    await evaluate(`localStorage.setItem(${JSON.stringify('flexcrew.chatview.v1.' + keptChat)}, ${JSON.stringify(forked.sessionName)})`);
    await setDock(['chat']);
    await openChat(forked.sessionName);
    await openChat(keptChat);
    await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] textarea[aria-label="Message to this chat"]:not([disabled])')`), 'The chat pane did not offer a composer for the pop-out check');
    await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Pop out chat"]').click()`);
    await waitFor(async () => !!popoutOf() && await inPopout(`!!document.querySelector('textarea[aria-label="Message to this chat"]:not([disabled])')`).catch(() => false), 'The chat did not appear in its own window', 20000);
    reply = 'Popout reply.';
    script = [];
    await inPopout(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the popout'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor(() => inPopout(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled in the popped-out chat');
    await inPopout(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
    await waitFor(() => inPopout(`document.querySelector('[aria-label="Messages"]').textContent.includes('Popout reply.')`), 'The popped-out chat did not show the answer', 20000);
    if (process.env.FLEXCREW_TEST_SHOTS) {
      popoutOf().showInactive();
      popoutOf().webContents.invalidate();
      await sleep(500);
      writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'popout-chat.png'), (await popoutOf().webContents.capturePage()).toPNG());
    }
    // Closing the window closes the pane: it does not come back by itself.
    popoutOf().close();
    await waitFor(() => !popoutOf(), 'The popped-out window did not close');
    await waitFor(async () => (await api('besideState', forked.sessionName)) === null, 'Closing the window must close the chat beside');
    assert.equal(await dockExists(), false, 'A closed popped-out pane does not return to the dock');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, keptChat);
    step('pop-out: Plan, Tasks and Chat can move to a window of their own (styles, theme, events work), the window cannot call the app, Dock back returns it, closing it closes the pane');

  });

  group('chat-window', ['timeline'], async () => {
  // ---- A chat in a window of its own: bound to its chat by the host, never by the page -------------
    const chatWindowOf = () => BrowserWindow.getAllWindows().find(window => !window.isDestroyed() && window.webContents.getURL().includes('chatWindow.html'));
    const inWindow = code => chatWindowOf().webContents.executeJavaScript(code);
    assert.match(await refused('openChatWindow', keptChat), /open here/, 'The chat the main window has open cannot also get a window');
    assert.match(await refused('openChatWindow', 'no-such-chat'), /not available/, 'A chat that does not exist gets no window');
    await api('openChatWindow', forked.sessionName);
    await waitFor(async () => !!chatWindowOf() && await inWindow(`!!document.querySelector('textarea[aria-label="Message to this chat"]:not([disabled])')`).catch(() => false), 'The chat window did not open with a composer', 20000);
    assert.equal(await inWindow('typeof window.agentApi'), 'undefined', 'A chat window has no access to the application API');
    assert.deepEqual(await inWindow('Object.keys(window.chatWindowApi).sort()'), ['approve', 'getState', 'interrupt', 'onEvent', 'openInApp', 'send', 'stage'], 'A chat window can only read, write to, stop and hand back its own chat');
    assert.ok(await inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('write one')`), 'The window shows its chat');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, keptChat, 'The main window keeps its chat');
    // Opening it from the list brings the window forward instead of opening a second copy.
    assert.equal((await api('switchSession', forked.sessionName)).sessionName, keptChat, 'A chat that has a window is not opened in the main window as well');
    assert.match(await refused('besideOpen', forked.sessionName), /own window/, 'Nor beside the open chat');
    reply = 'Window reply.';
    script = [];
    await inWindow(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the window'); box.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await waitFor(() => inWindow(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled in the window');
    await inWindow(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
    await waitFor(() => inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Window reply.')`), 'The window did not show the answer', 20000);
    assert.equal((await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'typed in the window'), false, 'The main window did not see what was said in the window');
    // A file chosen in the window is staged for that window's chat only, and goes out with its message.
    const windowFile = await inWindow(`window.chatWindowApi.stage([{ name: 'win.txt', mimeType: 'text/plain', data: ${JSON.stringify(Buffer.from('from the window').toString('base64'))} }])`);
    assert.equal(windowFile.length, 1);
    reply = 'Window reply with file.';
    assert.equal(await inWindow(`window.chatWindowApi.send('window file', ${JSON.stringify(windowFile)}).then(result => result.started)`), true);
    await waitFor(() => inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Window reply with file.')`), 'The window did not answer the message with a file', 20000);
    assert.equal(await inWindow(`window.chatWindowApi.getState().then(state => state.messages.some(message => message.content === 'window file' && message.attachments?.some(file => file.name === 'win.txt')))`), true, 'The file is on the message');
    await shot('chat-window');
    if (process.env.FLEXCREW_TEST_SHOTS) {
      chatWindowOf().showInactive();
      chatWindowOf().webContents.invalidate();
      await sleep(500);
      writeFileSync(join(process.env.FLEXCREW_TEST_SHOTS, 'chat-window-own.png'), (await chatWindowOf().webContents.capturePage()).toPNG());
    }
    // Closing the window releases the chat; the main window can then open it, with what was said.
    chatWindowOf().close();
    await waitFor(() => !chatWindowOf(), 'The chat window did not close');
    await api('switchSession', forked.sessionName);
    assert.ok((await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'typed in the window'), 'What was said in the window is in the chat');
    await openChat(keptChat);
    // "Open in app" hands the chat back: the window closes and the main window opens it.
    await api('openChatWindow', forked.sessionName);
    await waitFor(async () => !!chatWindowOf() && await inWindow(`!!document.querySelector('textarea[aria-label="Message to this chat"]')`).catch(() => false), 'The chat window did not open again', 20000);
    await inWindow(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Open in app').click()`);
    await waitFor(async () => !chatWindowOf() && (await evaluate('window.agentApi.getState()')).sessionName === forked.sessionName, 'Open in app did not open the chat in the main window', 20000);
    await openChat(keptChat);
    step('chat window: a chat works in a window bound to it by the host, the page has no application access, it is not opened twice, and closing or Open in app hands it back');

  });

  group('cowork-chats', ['deep-links'], async () => {
  // ---- A Cowork chat can be typed into beside another Cowork chat and in a window of its own ----------
    // The project folder is allowed up front (the question cannot be shown by a second host).
    const core = await import('@flexcrew/core');
    const coworkFolder = realpathSync(mkdtempSync(join(home, 'cowork-')));
    core.grantCoworkFolderAccess(coworkFolder, true);
    await api('setCoworkWorkspace', coworkFolder);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'cowork', 'A Cowork chat did not open');
    reply = 'Cowork reply in chat one.';
    script = [];
    await evaluate(`window.agentApi.sendMessage('first cowork chat')`);
    await idle();
    const coworkA = (await evaluate('window.agentApi.getState()')).sessionName;
    await evaluate(`window.agentApi.newSession('cowork', { keepWorkspace: true })`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName !== coworkA, 'A second Cowork chat did not open');
    const coworkB = (await evaluate('window.agentApi.getState()')).sessionName;
    reply = 'Cowork reply in chat two.';
    await evaluate(`window.agentApi.sendMessage('second cowork chat')`);
    await idle();
    await openChat(coworkA);
    // The list offers the other Cowork chat as writable.
    const views = await api('chatViewList');
    assert.equal(views.find(view => view.name === coworkB)?.writable, true, 'Another Cowork chat can be written to beside this one');
    // Beside: its own host, its own state, and nothing process-wide changes.
    const beside = await api('besideOpen', coworkB);
    assert.equal(beside.sessionName, coworkB);
    assert.equal(beside.agentMode, 'cowork');
    assert.equal((await evaluate('window.agentApi.getState()')).sessionName, coworkA, 'The open chat stays open');
    reply = 'Typed beside.';
    const sent = await api('besideSend', coworkB, 'typed beside the open chat');
    assert.equal(sent.started, true, 'A Cowork chat beside can start a turn');
    await waitFor(async () => (await api('besideState', coworkB)).messages.some(message => String(message.content).includes('Typed beside.')), 'The chat beside did not answer', 30000);
    const openState = await evaluate('window.agentApi.getState()');
    assert.equal(openState.messages.some(message => message.content === 'typed beside the open chat'), false, 'The open chat did not receive what was typed beside it');
    assert.equal(openState.coworkWorkspaceFolder, coworkFolder, 'The Cowork folder stays what it was');
    await api('besideClose');
    step('cowork chats: a Cowork chat beside another one is written to through its own host and changes nothing in the open chat');

    // In a window of its own.
    const chatWindowOf = () => BrowserWindow.getAllWindows().find(window => !window.isDestroyed() && window.webContents.getURL().includes('chatWindow.html'));
    const inWindow = code => chatWindowOf().webContents.executeJavaScript(code);
    await api('openChatWindow', coworkB);
    await waitFor(async () => !!chatWindowOf() && await inWindow(`!!document.querySelector('textarea[aria-label="Message to this chat"]:not([disabled])')`).catch(() => false), 'The Cowork chat window did not open', 20000);
    assert.ok(await inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Typed beside.')`), 'The window shows the chat, with what was said beside');
    reply = 'Window reply from Cowork.';
    await inWindow(`(() => { const box = document.querySelector('textarea[aria-label="Message to this chat"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'typed in the cowork window'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(() => inWindow(`!document.querySelector('button[aria-label="Send to this chat"]').disabled`), 'Send stayed disabled in the Cowork window');
    await inWindow(`document.querySelector('button[aria-label="Send to this chat"]').click()`);
    await waitFor(() => inWindow(`document.querySelector('[aria-label="Messages"]').textContent.includes('Window reply from Cowork.')`), 'The Cowork window did not show the answer', 30000);
    chatWindowOf().close();
    await waitFor(() => !chatWindowOf(), 'The Cowork chat window did not close');
    // A different kind of chat is refused beside, and a Cowork project folder that was never allowed is refused (not asked).
    assert.match(await refused('besideOpen', codeChat), /Code chat beside a Code chat, or a Cowork chat beside a Cowork chat/, 'A Code chat cannot be written to beside a Cowork chat');
    await openChat(codeChat);
    step('cowork chats: a Cowork chat works in a window of its own, and mixing kinds is refused');
  });

  group('schedules', ['worktree'], async () => {
  // ---- Triggered runs: a schedule that works in its own worktree --------------------------------
    const schedInput = { name: 'Nightly tidy', prompt: 'tidy up', frequency: 'manual', workDir: repoProject, permissionMode: 'act' };
    assert.ok(await evaluate(`window.agentApi.saveSchedule(${JSON.stringify({ ...schedInput, automation: { draftPullRequest: true } })}).then(() => false, e => /worktree/.test(e.message))`), 'A draft pull request without a worktree must be refused');
    assert.equal((await evaluate('window.agentApi.getState()')).schedules.some(task => task.name === 'Nightly tidy'), false, 'A refused schedule must not be saved');
    const withSchedule = await api('saveSchedule', { ...schedInput, automation: { worktree: true, maxMinutes: 5 } });
    const tidy = withSchedule.schedules.find(task => task.name === 'Nightly tidy');
    assert.deepEqual(await api('scheduleAutomation', tidy.id), { trigger: { kind: 'time' }, worktree: true, draftPullRequest: false, maxMinutes: 5 });
    const chatBeforeRun = (await evaluate('window.agentApi.getState()')).sessionName;
    const worktreesBefore = new Set(readdirSync(join(repoProject, '.flexcrew', 'worktrees')));
    script = [{ tool: 'write_file', args: { path: 'sched.txt', content: 'by schedule' } }, 'Tidied.'];
    await api('runSchedule', tidy.id);
    await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(tidy.id)})`))[0]?.status === 'success', 'The scheduled run did not finish', 40000);
    const runWorktree = readdirSync(join(repoProject, '.flexcrew', 'worktrees')).find(name => !worktreesBefore.has(name) && !name.endsWith('.json'));
    assert.ok(runWorktree, 'The run must get its own worktree');
    assert.equal(readFileSync(join(repoProject, '.flexcrew', 'worktrees', runWorktree, 'sched.txt'), 'utf8').trim(), 'by schedule', 'The run works in its worktree');
    assert.equal(existsSync(join(repoProject, 'sched.txt')), false, 'The project folder is not touched');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the run');
    assert.equal(await api('pollScheduleTriggers'), 0, 'A time schedule is not started by the event poll');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    step('schedule: a run in its own worktree works on its own branch, leaves the project folder alone, and invalid options are refused');

    // ---- The draft pull request and the event triggers, through the real git and the real process runner.
    // A fake `gh` first on PATH answers like the GitHub CLI and records what it is asked; the push goes into a
    // local bare repository (pushInsteadOf), so Git itself really pushes. Nothing reaches GitHub.
    const hostDir = realpathSync(mkdtempSync(join(tmpdir(), 'trigger-host-')));
    const bareRemote = join(hostDir, 'remote.git');
    const ghCalls = join(hostDir, 'gh.log');
    const prFlag = join(hostDir, 'pr-exists');
    writeFileSync(join(hostDir, 'checks.json'), '[{"bucket":"pass","link":"https://ci.example.com/ok","name":"Build","workflow":"Tests"}]');
    writeFileSync(join(hostDir, 'issues.json'), '[]');
    writeFileSync(join(hostDir, 'gh'), `#!/bin/sh
echo "$*" >> '${ghCalls}'
case "$1 $2" in
  "auth status") exit 0 ;;
  "pr view") [ -f '${prFlag}' ] || { echo 'no pull requests found' >&2; exit 1; }
    echo '{"autoMergeRequest":null,"baseRefName":"main","headRefName":"watched","isDraft":true,"number":31,"state":"OPEN","title":"Watched","url":"https://github.com/o/r/pull/31"}' ;;
  "pr create") cat > '${join(hostDir, 'body.txt')}'; touch '${prFlag}'; echo 'https://github.com/o/r/pull/31' ;;
  "pr checks") cat '${join(hostDir, 'checks.json')}'; exit 1 ;;
  "run view") echo "log: semgrep found a hardcoded secret" ;;
  "issue list") cat '${join(hostDir, 'issues.json')}' ;;
  "issue view") echo '{"number":9,"title":"Login page crashes","body":"It crashes on submit when the password is empty.","url":"https://github.com/o/r/issues/9"}' ;;
  *) echo "unexpected: $*" >&2; exit 2 ;;
esac
`, { mode: 0o755 });
    const trigOriginalPath = process.env.PATH;
    process.env.PATH = `${hostDir}:${trigOriginalPath}`;
    try {
      gitRun(hostDir, 'init', '-q', '--bare', '-b', 'main', bareRemote);
      gitRun(repoProject, 'config', 'user.name', 'T');
      gitRun(repoProject, 'config', 'user.email', 't@example.com');
      const baseBranch = gitRun(repoProject, 'branch', '--show-current');
      assert.equal(baseBranch, 'main');
      gitRun(repoProject, 'remote', 'add', 'origin', 'git@github.com:o/r.git');
      gitRun(repoProject, 'config', `url.${bareRemote}.pushInsteadOf`, 'git@github.com:o/r.git');
      gitRun(repoProject, 'push', '-q', 'origin', 'main');
      gitRun(repoProject, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');

      // A run that commits opens a draft pull request: the branch is pushed for real, gh is asked for a draft, never to merge.
      const prInput = { name: 'Open a draft', prompt: 'fix and commit', frequency: 'manual', workDir: repoProject, permissionMode: 'act' };
      const prTask = (await api('saveSchedule', { ...prInput, automation: { worktree: true, draftPullRequest: true, maxMinutes: 5 } })).schedules.find(task => task.name === 'Open a draft');
      script = [{ tool: 'write_file', args: { path: 'drafted.txt', content: 'by a triggered run' } }, { tool: 'run_shell', args: { command: 'git add -A && git commit -q -m "Fix by schedule"' } }, 'Committed.'];
      await api('runSchedule', prTask.id);
      await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(prTask.id)})`))[0]?.status === 'success', 'The draft pull request run did not finish', 60000);
      await waitFor(() => existsSync(prFlag), 'The run did not ask for a pull request', 20000);
      const prBranches = gitRun(bareRemote, 'branch', '--list', 'flexcrew/*');
      assert.ok(prBranches.includes('flexcrew/'), `The run's branch must have been pushed to the remote: ${JSON.stringify(prBranches)}`);
      const prLog = readFileSync(ghCalls, 'utf8');
      assert.match(prLog, /pr create --title Open a draft --body-file - --base main --head flexcrew\/\S+ --draft/, 'gh is asked for a DRAFT pull request');
      assert.ok(!/merge|--auto|--admin/.test(prLog), 'A triggered run never merges or turns on auto-merge');
      assert.match(readFileSync(join(hostDir, 'body.txt'), 'utf8'), /Opened by the FlexCrew schedule "Open a draft"/);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the run');
      // Its pull request is still open, so the same schedule does not start again over it.
      rmSync(prFlag, { force: true });

      // A failed check on the watched branch starts one run with the failure text fenced as untrusted; the same failure never starts a second.
      const watched = (await api('saveSchedule', { name: 'Fix failing checks', prompt: 'fix the failing check', frequency: 'manual', enabled: true, workDir: repoProject, permissionMode: 'act', automation: { trigger: { kind: 'failed-check', branch: 'watched' }, worktree: true, maxMinutes: 5 } })).schedules.find(task => task.name === 'Fix failing checks');
      writeFileSync(prFlag, '');
      // The poll waits for a quiet moment (a run that just finished may still be wrapping up), so the first
      // look is repeated until the host was really asked; it never starts anything.
      await waitFor(async () => { assert.equal(await api('pollScheduleTriggers'), 0, 'Passing checks start nothing (and this first look only records what exists)'); return /pr view watched/.test(readFileSync(ghCalls, 'utf8')); }, 'The first look did not reach the host', 30000);
      writeFileSync(join(hostDir, 'checks.json'), '[{"bucket":"fail","link":"https://github.com/o/r/actions/runs/777/job/888","name":"Semgrep","workflow":"Security Scan"}]');
      userPrompts.length = 0;
      script = ['Looked at the failure.'];
      await waitFor(async () => (await api('pollScheduleTriggers')) === 1, 'A failed check starts one run', 30000);
      await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(watched.id)})`))[0]?.status === 'success', 'The failed-check run did not finish', 60000);
      const failurePrompt = userPrompts.find(text => text.includes('Semgrep'));
      assert.ok(failurePrompt, 'The run was told which check failed');
      assert.ok(failurePrompt.includes('semgrep found a hardcoded secret'), 'It got the failing job\'s log');
      assert.match(failurePrompt, /Do not push and do not merge/i, 'It was told not to push or merge');
      assert.ok(/untrusted|<<<|EXTERNAL|data/i.test(failurePrompt), 'The host text is fenced as untrusted');
      assert.match(readFileSync(ghCalls, 'utf8'), /run view 777 --log-failed --job 888/);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the failed-check run');
      assert.equal(await api('pollScheduleTriggers'), 0, 'The same failure does not start a second run');
      await api('deleteSchedule', watched.id);

      // A new issue with the label starts one run; the issues that were there on the first look never do.
      writeFileSync(join(hostDir, 'issues.json'), '[{"number":4,"title":"Old bug","url":"https://github.com/o/r/issues/4"}]');
      const labelled = (await api('saveSchedule', { name: 'Triage bugs', prompt: 'triage the issue', frequency: 'manual', enabled: true, workDir: repoProject, permissionMode: 'act', automation: { trigger: { kind: 'issue-label', label: 'bug' }, worktree: true, maxMinutes: 5 } })).schedules.find(task => task.name === 'Triage bugs');
      await waitFor(async () => { assert.equal(await api('pollScheduleTriggers'), 0, 'The first look only records the issues that exist'); return /issue list .*--label bug/.test(readFileSync(ghCalls, 'utf8')); }, 'The first issue look did not reach the host', 30000);
      writeFileSync(join(hostDir, 'issues.json'), '[{"number":4,"title":"Old bug","url":"https://github.com/o/r/issues/4"},{"number":9,"title":"Login page crashes","url":"https://github.com/o/r/issues/9"}]');
      userPrompts.length = 0;
      script = ['Triaged.'];
      // A poll that finds the host still busy starts nothing and changes nothing, so asking again is safe.
      await waitFor(async () => (await api('pollScheduleTriggers')) === 1, 'A new labelled issue starts one run', 30000);
      await waitFor(async () => (await evaluate(`window.agentApi.getScheduleRuns(${JSON.stringify(labelled.id)})`))[0]?.status === 'success', 'The issue run did not finish', 60000);
      assert.ok(userPrompts.some(text => text.includes('Login page crashes') && text.includes('crashes on submit')), 'The run was told about the new issue and its text');
      assert.match(readFileSync(ghCalls, 'utf8'), /issue view 9 --json number,title,body,url/);
      assert.ok(!userPrompts.some(text => text.includes('Old bug')), 'An issue that was already there is not the trigger');
      assert.match(readFileSync(ghCalls, 'utf8'), /issue list --state open --limit 30 --json number,title,url --label bug/);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === chatBeforeRun, 'The chat that was open did not come back after the issue run');
      assert.equal(await api('pollScheduleTriggers'), 0, 'The same issue does not start a second run');
      await api('deleteSchedule', labelled.id);
      await api('deleteSchedule', prTask.id);
    } finally {
      process.env.PATH = trigOriginalPath;
      gitRun(repoProject, 'remote', 'remove', 'origin');
    }
    step('schedule: a run that commits pushes its branch and opens a draft pull request (never a merge), a failed check and a new labelled issue each start exactly one run (real git and process runner, fake host CLI)');

  });

  group('layout', ['deep-links'], async () => {
  // ---- Window layout: the shell, the chat and the terminal each keep their own place ---------------
    const geometry = () => evaluate(`(() => {
      const box = element => { if (!element) return null; const r = element.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
      const withText = text => Array.from(document.querySelectorAll('button, h1, h2, span')).find(el => el.textContent.trim() === text);
      return { win: { w: innerWidth, h: innerHeight }, overflowY: document.documentElement.scrollHeight - innerHeight, overflowX: document.documentElement.scrollWidth - innerWidth,
        sideChat: box(withText('Side Chat')), terminal: box(document.querySelector('section[aria-label="Terminal"]')) };
    })()`);
    // A brand-new, empty Code chat: its composer sits in the middle of the page.
    await api('newSession', 'build', { keepWorkspace: true });
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.length === 0, 'The new chat was not empty');
    let g = await geometry();
    assert.ok(g.overflowY <= 1 && g.overflowX <= 1, `The page must not scroll: ${JSON.stringify(g)}`);
    assert.ok(g.sideChat && g.sideChat.top >= 0 && g.sideChat.top < 90, `The chat header must stay at the top of the window: ${JSON.stringify(g.sideChat)}`);
    // Opening the terminal from the button under the composer.
    assert.equal(await evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim().startsWith('Terminal')); if (!b) return false; b.click(); return true; })()`), true, 'The empty chat must offer a terminal');
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"] .xterm-rows')`), 'The terminal did not open');
    await waitFor(() => evaluate(`document.querySelector('section[aria-label="Terminal"] .xterm-rows')?.textContent.trim().length > 3`), 'The shell prompt did not appear');
    await sleep(500);
    g = await geometry();
    assert.ok(g.overflowY <= 1 && g.overflowX <= 1, `Opening the terminal must not make the page scroll: ${JSON.stringify(g)}`);
    assert.ok(g.sideChat.top >= 0 && g.sideChat.top < 90, `The chat header must stay at the top with the terminal open: ${JSON.stringify(g.sideChat)}`);
    assert.ok(g.terminal.bottom >= g.win.h - 40, `The terminal sits at the bottom of the window, not in the middle: ${JSON.stringify(g.terminal)} in ${g.win.h}px`);
    assert.ok(g.terminal.height < g.win.h / 2, `The terminal is a strip, not half the window: ${JSON.stringify(g.terminal)}`);
    // The prompt is drawn in a monospace grid: about 7 px a character at 12 px, not spread across the row.
    const cell = await evaluate(`(() => { const row = Array.from(document.querySelectorAll('section[aria-label="Terminal"] .xterm-rows > div')).find(r => r.textContent.trim().length > 8); if (!row) return null; const text = row.textContent.replace(/\\s+$/, ''); const range = document.createRange(); range.selectNodeContents(row); return range.getBoundingClientRect().width / Math.max(row.textContent.length, 1); })()`);
    assert.ok(cell !== null && cell > 4 && cell < 11, `Terminal characters must be monospace-sized (got ${cell}px per cell)`);
    // A terminal is a character grid: even with the "system" (proportional) code font chosen in Settings it
    // must be drawn in a fixed-width font, or letters spread across the row.
    const fonts = async () => evaluate(`(() => { const view = document.querySelector('section[aria-label="Terminal"] [data-terminal-tab]'); const grid = view.querySelector('.xterm-rows'); return { view: getComputedStyle(view).fontFamily, grid: getComputedStyle(grid).fontFamily }; })()`);
    for (const codeFont of ['mono', 'system']) {
      await evaluate(`(() => { localStorage.setItem('flexcrew.display.v1', JSON.stringify({ interfaceSize: 'default', codeFont: ${JSON.stringify(codeFont)}, codeSize: 12 })); return true; })()`);
      win.webContents.reload();
      await waitFor(async () => !!(await evaluate('window.agentApi?.getState()').catch(() => null)), 'The window did not come back after a reload', 20000);
      await sleep(500);
      await evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim().startsWith('Terminal')); b?.click(); return true; })()`);
      await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"] .xterm-rows')`), 'The terminal did not open');
      const used = await fonts();
      assert.ok(/monospace/.test(used.view) && !/sans-serif/.test(used.view), `The terminal must use a monospace font with code font "${codeFont}" (got ${used.view})`);
      assert.ok(/monospace/.test(used.grid), `The terminal grid must use a monospace font with code font "${codeFont}" (got ${used.grid})`);
      await sleep(400);
      await shot(`layout-terminal-${codeFont}-font`);
    }
    await evaluate(`(() => { localStorage.removeItem('flexcrew.display.v1'); return true; })()`);
    await shot('layout-empty-code-terminal');
    // Chat and Design keep the same shell: nothing scrolls, the header stays, the content fills the window.
    for (const mode of ['chat', 'design']) {
      await api('setMode', mode);
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode, `${mode} mode did not open`);
      await sleep(300);
      g = await geometry();
      assert.ok(g.overflowY <= 1 && g.overflowX <= 1, `${mode} mode must not scroll the page: ${JSON.stringify(g)}`);
      await shot(`layout-${mode}`);
    }
    await api('setMode', 'build');
    step('layout: an empty Code chat keeps its header on top and the terminal at the bottom in a monospace grid; Chat and Design do not scroll the page');
  });

  group('text-fit', ['deep-links'], async () => {
  // ---- Text fits where it is drawn: nothing spills over its neighbours, is cut off without an ellipsis, runs off the window or sits under another panel ----
    const problems = [];
    const check = async screen => {
      await sleep(300);
      const findings = await textFit();
      if (findings.length) problems.push(formatTextFit(screen, findings));
      await shot(`text-fit-${screen}`);
    };
    // The probe itself: text made to spill and text cut without an ellipsis must both be found.
    await evaluate(`(() => { const d = document.createElement('div'); d.id = 'text-fit-check'; d.style.cssText = 'position:fixed;left:10px;top:10px;z-index:99999'; d.innerHTML = '<div style="width:40px;white-space:nowrap">spilling text far too long</div><div style="width:40px;overflow:hidden;white-space:nowrap">clipped text far too long</div>'; document.body.appendChild(d); return true; })()`);
    const selfCheck = await textFit();
    await evaluate(`document.getElementById('text-fit-check')?.remove(); true`);
    assert.ok(selfCheck.some(f => f.kind === 'spills out' && f.text.startsWith('spilling')) && selfCheck.some(f => f.kind === 'cut off' && f.text.startsWith('clipped')), `The text-fit probe missed a planted problem: ${JSON.stringify(selfCheck)}`);
    const clickLabel = label => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(`button[aria-label="${label}"]`)}); if (!b) return false; b.click(); return true; })()`);
    const sectionButtons = `Array.from(document.querySelectorAll('nav[aria-label="Settings sections"] button:not([aria-label="Back to app"])'))`;
    const state = await evaluate('window.agentApi.getState()');
    const chat = state.sessionName;
    const original = win.getSize();
    try {
      for (const [width, height] of [[900, 600], [1280, 820], [1440, 900]]) {
        win.setSize(width, height);
        await sleep(300);
        const size = `${width}x${height}`;
        for (const mode of ['build', 'cowork', 'chat']) {
          await api('setMode', mode);
          await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode, `${mode} mode did not open`);
          await check(`${size}-${mode}`);
        }
        await api('setMode', 'build');
        await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'build', 'Code mode did not open again');
        await openChat(chat);
        const openSideChat = async () => {
          assert.ok(await clickLabel('Side Chat'), 'The chat header has no Side Chat button');
          await waitFor(() => evaluate(`!!document.querySelector('#side-chat-panel')`), 'Side Chat did not open');
        };
        // The right sidebar, when it fits, then Side Chat beside it.
        await clickLabel('Open sidebar');
        await check(`${size}-right-sidebar`);
        await openSideChat();
        await check(`${size}-side-chat`);
        await evaluate(`document.querySelector('button[aria-label="Close side chat"]')?.click(); true`);
        // The dock (Plan and Tasks need no Git), then Side Chat too: the most crowded the window gets.
        // Opening another chat and coming back loads the dock layout (and closes Side Chat, which belongs to one visit).
        await evaluate(`localStorage.setItem(${JSON.stringify(`flexcrew.dock.v1.${chat}`)}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['plan', 'tasks'], active: 'plan' } }))`);
        await api('newSession', 'build', { keepWorkspace: true });
        await openChat(chat);
        await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"]')`), 'The dock did not open');
        await check(`${size}-dock`);
        // The dock may step aside for Side Chat, but it is only hidden: the same panes come back, so a docked file keeps unsaved text.
        const dockState = () => evaluate(`(() => { const dock = document.querySelector('aside[aria-label="Docked panes"]'); return dock ? { same: dock.dataset.sameDock === '1', shown: getComputedStyle(dock).visibility !== 'hidden' && !dock.inert } : null; })()`);
        await evaluate(`document.querySelector('aside[aria-label="Docked panes"]').dataset.sameDock = '1'; true`);
        await openSideChat();
        await check(`${size}-side-chat-and-dock`);
        const besideSideChat = await dockState();
        assert.ok(besideSideChat?.same, `Opening Side Chat at ${size} replaced the dock, which drops what its panes hold`);
        if (width === 900) assert.equal(besideSideChat.shown, false, 'At 900 wide the dock steps aside for Side Chat');
        await evaluate(`document.querySelector('button[aria-label="Close side chat"]')?.click(); true`);
        await waitFor(async () => { const dock = await dockState(); return !!dock?.same && dock.shown; }, `The dock did not come back unchanged after Side Chat closed at ${size}`);
        await evaluate(`localStorage.removeItem(${JSON.stringify(`flexcrew.dock.v1.${chat}`)}); true`);
        await api('newSession', 'build', { keepWorkspace: true });
        await openChat(chat);
        // Every Settings section.
        assert.ok(await clickLabel('Settings'), 'The rail has no Settings button');
        await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not open');
        const sections = await evaluate(`${sectionButtons}.map(b => b.textContent.trim())`);
        assert.ok(sections.length > 10, `Settings lists its sections: ${JSON.stringify(sections)}`);
        for (const name of sections) {
          await evaluate(`${sectionButtons}.find(b => b.textContent.trim() === ${JSON.stringify(name)})?.click()`);
          await waitFor(() => evaluate(`${sectionButtons}.find(b => b.textContent.trim() === ${JSON.stringify(name)})?.getAttribute('aria-current') === 'page'`), `Settings did not show ${name}`);
          await check(`${size}-settings-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
        }
        await evaluate(`document.querySelector('nav[aria-label="Settings sections"] button[aria-label="Back to app"]').click()`);
        await waitFor(() => evaluate(`!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not close');
      }
    } finally {
      win.setSize(original[0], original[1]);
      await evaluate(`localStorage.removeItem(${JSON.stringify(`flexcrew.dock.v1.${chat}`)}); true`).catch(() => {});
      await api('setMode', 'build').catch(() => {});
    }
    if (process.env.FLEXCREW_TEST_TEXT_FIT_REPORT_ONLY) { if (problems.length) say(`text-fit findings:\n${problems.join('\n')}`); }
    else assert.equal(problems.length, 0, `Text does not fit:\n${problems.join('\n')}`);
    step('text fit: Code, Cowork and Chat, the right sidebar, Side Chat, the dock and every Settings section, at 900x600, 1280x820 and 1440x900: no text spills, is cut off, runs off the window or sits under another panel');
  });

  for (const name of GROUP_NAMES) if (!registry.has(name)) throw new Error(`Group ${name} is not defined`);
  for (const name of GROUP_NAMES) if (SELECTED.includes(name)) await runGroup(name);
  say(SELECTED.length === GROUP_NAMES.length ? 'Code workspace: all checks passed.' : `Code workspace: ${SELECTED.join(', ')} passed.`);
  await leave(0);
} catch (error) {
  console.error(error);
  // Context for a failed check: what the agent was told, what is on screen, and renderer errors.
  console.error('tool results:', toolResults.slice(-4), '\nscript left:', script);
  if (win) console.error('state:', await evaluate(`window.agentApi.getState().then(s => ({ processing: s.processing, mode: s.permissionMode, tail: s.messages.slice(-4).map(m => [m.role, m.kind, String(m.content).slice(0, 160)]) }))`).catch(() => ''), '\nerrors:', await evaluate('window.__errors').catch(() => ''), '\ndialog:', await evaluate(`document.querySelector('[role="dialog"]')?.innerText.slice(0, 300)`).catch(() => ''));
  if (win) console.error('page:', await evaluate('document.body.innerText.slice(-700)').catch(() => ''), '\nconsole:', consoleLines.slice(-40));
  await leave(1);
}
