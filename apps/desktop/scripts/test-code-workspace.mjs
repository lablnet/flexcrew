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
import deepLinksGroup from './code-workspace/deep-links.mjs';
import terminalGroup from './code-workspace/terminal.mjs';
import contextGroup from './code-workspace/context.mjs';
import planModesGroup from './code-workspace/plan-modes.mjs';
import autoModeGroup from './code-workspace/auto-mode.mjs';
import spendingGroup from './code-workspace/spending.mjs';
import filePaneGroup from './code-workspace/file-pane.mjs';
import changesPaneGroup from './code-workspace/changes-pane.mjs';
import codeReviewGroup from './code-workspace/code-review.mjs';
import screenshotsGroup from './code-workspace/screenshots.mjs';
import marketingCapturesGroup from './code-workspace/marketing-captures.mjs';
import toolsOnDemandGroup from './code-workspace/tools-on-demand.mjs';
import backgroundCommandsGroup from './code-workspace/background-commands.mjs';
import steeringGroup from './code-workspace/steering.mjs';
import finishCheckGroup from './code-workspace/finish-check.mjs';
import memoryGroup from './code-workspace/memory.mjs';
import allowSuggestionsGroup from './code-workspace/allow-suggestions.mjs';
import specialistWorktreeGroup from './code-workspace/specialist-worktree.mjs';
import parallelGroup from './code-workspace/parallel.mjs';
import parallelModesGroup from './code-workspace/parallel-modes.mjs';
import suggestionsGroup from './code-workspace/suggestions.mjs';
import worktreeGroup from './code-workspace/worktree.mjs';
import pullRequestGroup from './code-workspace/pull-request.mjs';
import otherChatsGroup from './code-workspace/other-chats.mjs';
import previewGroup from './code-workspace/preview.mjs';
import testResultsGroup from './code-workspace/test-results.mjs';
import terminalIsolationGroup from './code-workspace/terminal-isolation.mjs';
import newChatGroup from './code-workspace/new-chat.mjs';
import raceGroup from './code-workspace/race.mjs';
import timelineGroup from './code-workspace/timeline.mjs';
import dockGroup from './code-workspace/dock.mjs';
import browserControlGroup from './code-workspace/browser-control.mjs';
import tasksGroup from './code-workspace/tasks.mjs';
import designCompareGroup from './code-workspace/design-compare.mjs';
import remoteGroup from './code-workspace/remote.mjs';
import remoteChatGroup from './code-workspace/remote-chat.mjs';
import serverGroup from './code-workspace/server.mjs';
import skillRecorderGroup from './code-workspace/skill-recorder.mjs';
import voiceTasksGroup from './code-workspace/voice-tasks.mjs';
import nestedSessionGroup from './code-workspace/nested-session.mjs';
import sideChatGroup from './code-workspace/side-chat.mjs';
import crewGroup from './code-workspace/crew.mjs';
import testsPaneGroup from './code-workspace/tests-pane.mjs';
import popOutGroup from './code-workspace/pop-out.mjs';
import chatWindowGroup from './code-workspace/chat-window.mjs';
import coworkChatsGroup from './code-workspace/cowork-chats.mjs';
import chatListGroup from './code-workspace/chat-list.mjs';
import schedulesGroup from './code-workspace/schedules.mjs';
import layoutGroup from './code-workspace/layout.mjs';
import projectPaneGroup from './code-workspace/project-pane.mjs';
import sidePanelGroup from './code-workspace/side-panel.mjs';
import textFitGroup from './code-workspace/text-fit.mjs';
import smallWindowGroup from './code-workspace/small-window.mjs';
import accessibilityGroup from './code-workspace/accessibility.mjs';
import incognitoGroup from './code-workspace/incognito.mjs';
import researchGroup from './code-workspace/research.mjs';
import subagentsGroup from './code-workspace/subagents.mjs';
import syncGroup from './code-workspace/sync.mjs';
import realCloudGroup from './code-workspace/real-cloud.mjs';
import { startFakeCloud } from './code-workspace/fixtures/fake-cloud.mjs';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The state the groups share and change: the chats and folders one group leaves for the next, the
 * model fixture's next replies (`reply`, `script`, `suggestionReply`), the window. Each group lives
 * in `code-workspace/<name>.mjs` and reads and writes it as `S.<name>`.
 */
const S = {};

/**
 * The groups of checks, in the order a full run takes them. Each runs alone with
 * `--only <name>[,<name>...]` (or FLEXCREW_TEST_ONLY=<names>), after the groups it needs
 * (`group(name, needs, ...)` below). `--list` prints the names; no selection runs everything.
 */
const GROUP_NAMES = ['deep-links', 'terminal', 'context', 'plan-modes', 'auto-mode', 'spending', 'file-pane', 'changes-pane', 'code-review', 'screenshots', 'parallel', 'parallel-modes', 'suggestions', 'subagents', 'tools-on-demand', 'background-commands', 'steering', 'finish-check', 'memory', 'allow-suggestions', 'worktree', 'specialist-worktree', 'pull-request', 'other-chats', 'preview', 'test-results', 'terminal-isolation', 'new-chat', 'race', 'timeline', 'side-chat', 'dock', 'tasks', 'tests-pane', 'design-compare', 'remote', 'remote-chat', 'server', 'skill-recorder', 'crew', 'voice-tasks', 'nested-session', 'pop-out', 'chat-window', 'cowork-chats', 'chat-list', 'schedules', 'layout', 'text-fit', 'small-window', 'accessibility', 'incognito', 'research', 'project-pane', 'side-panel', 'sync', 'real-cloud', 'browser-control', 'marketing-captures'];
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
S.nextAnswer = 0;
dialog.showMessageBox = async (...args) => {
  const options = args.at(-1);
  dialogs.push(options);
  return { response: S.nextAnswer, checkboxChecked: false };
};

/**
 * What the model fixture answers. `reply` is the default text. `script` holds scripted steps for
 * the next requests, in order: a string is a text reply, `{ tool, args }` is one tool call,
 * `{ calls: [{ tool, args }, …] }` is several tool calls in ONE reply (they run at the same time),
 * `{ hold: text }` is a text reply kept back until `S.releaseHeld()`, and `{ wait: ms, then: step }` answers
 * `step` after `ms` (a slow model: the turn is busy without running a command, the same on every system).
 */
S.reply = 'ok';
S.script = [];
/**
 * Scripted steps for specialists (subagents) only, in order. A specialist left in the background
 * asks the model at the same time as the agent that started it, so the two cannot share `script`.
 * While this list has steps, a specialist's request takes from it; otherwise from `script` as before.
 */
S.specialistScript = [];
/** Scripted answers for requests without tools (side questions such as a review), in order. */
const sideReplies = [];
/** The fixture's answer to a prompt-suggestion request; NONE means no suggestion. */
S.suggestionReply = 'NONE';
let callSeq = 0;
/** Tool results the fixture was sent, so tests can check what the agent was told. */
const toolResults = [];
/** The model named by each request, so tests can check which model a chat used. */
const requestModels = [];
/** The system text of each request (instructions and the per-turn context), so tests can check what an agent was told about itself. */
const systemPrompts = [];
/** The text of the user and assistant messages of each request with tools, in order, so tests can check what conversation an agent was given. */
const requestHistories = [];
/** The names of the tools each request carried, so tests can check which tools the model was shown. */
const requestTools = [];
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
    requestTools.push((input.tools ?? []).map(tool => tool.function?.name ?? tool.name));
    if (input.tools?.length) requestHistories.push((input.messages ?? []).filter(message => (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string' && message.content).map(message => message.content));
    systemPrompts.push((input.messages ?? []).filter(message => message.role === 'system').map(message => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content))).join('\n'));
    const lastUser = input.messages?.filter(message => message.role === 'user').at(-1);
    if (lastUser) userPrompts.push(typeof lastUser.content === 'string' ? lastUser.content : JSON.stringify(lastUser.content));
    // Every result of the last reply's tool calls, in order (several calls in one reply each have one).
    const trailing = [];
    for (let index = (input.messages?.length ?? 0) - 1; index >= 0 && input.messages[index].role === 'tool'; index--) trailing.unshift(input.messages[index]);
    for (const result of trailing) toolResults.push(typeof result.content === 'string' ? result.content : JSON.stringify(result.content));
    // Side requests (chat titles, summaries) carry no tools and must not use up scripted steps.
    // "What will the user ask next?" has its own answer, so it never uses up another scripted reply.
    const lastText = typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content ?? '');
    if (lastText.includes('Predict the single most likely next message')) return respond(input, response, S.suggestionReply);
    // A specialist's own conversation starts with its brief; a follow-up is the last thing it was told.
    const users = (input.messages ?? []).filter(message => message.role === 'user').map(message => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content)));
    const fromSpecialist = users.some(text => text.startsWith('You are a subagent working for another agent'));
    const next = fromSpecialist && S.specialistScript.length && input.tools?.length ? S.specialistScript.shift() : S.script.length && input.tools?.length ? S.script.shift() : !input.tools?.length && sideReplies.length ? sideReplies.shift() : S.reply;
    if (typeof next === 'object' && next.wait) {
      await new Promise(done => setTimeout(done, next.wait));
      return respond(input, response, next.then);
    }
    // A held reply keeps its chat "working" until the test releases it.
    if (typeof next === 'object' && next.hold) {
      await new Promise(release => { held.push(release); });
      return respond(input, response, next.hold);
    }
    return respond(input, response, next);
  });
});

/** Replies the fixture is holding back; several requests can be held at once (parallel subagents). */
const held = [];
/** Releases every reply the fixture is holding, if any. */
S.releaseHeld = () => { for (const release of held.splice(0)) release(); };

function respond(input, response, next) {
  {
    const message = typeof next === 'string'
      ? { role: 'assistant', content: next }
      : { role: 'assistant', content: '', tool_calls: (next.calls ?? [next]).map((call, index) => ({ index, id: `call_${++callSeq}`, type: 'function', function: { name: call.tool, arguments: JSON.stringify(call.args) } })) };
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
      for (const call of message.tool_calls) {
        chunk({ role: 'assistant', content: null, tool_calls: [{ index: call.index, id: call.id, type: 'function', function: { name: call.function.name, arguments: '' } }] });
        const text = call.function.arguments;
        const half = Math.ceil(text.length / 2);
        for (const piece of [text.slice(0, half), text.slice(half)]) chunk({ tool_calls: [{ index: call.index, function: { arguments: piece } }] });
      }
    } else {
      chunk(message);
    }
    response.end(`data: ${JSON.stringify({ id: responseId, object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`);
  }
}

const sleep = ms => new Promise(done => setTimeout(done, ms));
/** Image pixels per screen point for a capture of `display` (captures are capped at 3840 px). */
const captureScale = display => Math.min(display.scaleFactor, 3840 / Math.max(display.size.width, display.size.height));
// (shared state lives on S)
const consoleLines = [];
const evaluate = code => S.win.webContents.executeJavaScript(code);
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
  S.cloud?.close();
  app.emit('before-quit', { preventDefault() {} });
  await sleep(300);
  app.exit(code);
};
/** Call a host API from the app window; `refused` returns the error message, or null when it worked. */
const api = (method, ...args) => evaluate(`window.agentApi.${method}(...${JSON.stringify(args)})`);
const refused = (method, ...args) => evaluate(`window.agentApi.${method}(...${JSON.stringify(args)}).then(() => null, e => e.message)`);
/** Text that does not fit on the current screen (`lib/textFitProbe.mjs`). */
const textFit = () => S.win.webContents.executeJavaScript(TEXT_FIT_PROBE);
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
  S.win.showInactive();
  S.win.webContents.invalidate();
  await sleep(400);
  writeFileSync(join(folder, `${name}.png`), (await S.win.webContents.capturePage()).toPNG());
};

try {
  // The cloud the `sync` group talks to. The app reads its address when it starts, so it exists first; nobody is
  // signed in until that group signs in, so no other group sees any sync activity.
  // `real-cloud` is the one group that talks to a real server and web app instead (see that file): it is opt-in.
  if (process.env.FLEXCREW_TEST_REAL_API && process.env.FLEXCREW_TEST_REAL_WEB) {
    process.env.FLEXCREW_API_URL = process.env.FLEXCREW_TEST_REAL_API;
    process.env.FLEXCREW_WEB_URL = process.env.FLEXCREW_TEST_REAL_WEB;
  } else {
    S.cloud = await startFakeCloud();
    process.env.FLEXCREW_API_URL = S.cloud.url;
    process.env.FLEXCREW_WEB_URL = S.cloud.url;
  }
  // FLEXCREW_TEST_OUT names another build folder, so a check need not replace the `out/` a running dev app uses.
  await import(pathToFileURL(resolve(desktop, process.env.FLEXCREW_TEST_OUT ?? 'out', 'main/index.js')).href);
  // (shared state lives on S)
  await waitFor(async () => {
    const found = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().includes('index.html'));
    if (found && found !== S.win) found.webContents.on('console-message', event => { if (event.level === 'error') consoleLines.push(event.message); });
    if (found && found !== S.win) { found.webContents.on('render-process-gone', (_e, details) => consoleLines.push(`RENDERER GONE: ${JSON.stringify(details)}`)); found.webContents.on('did-start-navigation', (_e, url, _i, isMain) => { if (isMain) consoleLines.push(`NAVIGATED: ${url}`); }); }
    S.win = found;
    if (!S.win || S.win.webContents.isLoading()) return false;
    S.state = await evaluate('window.agentApi?.getState()');
    return !!S.state;
  }, 'Desktop agent did not initialize', 20000).catch(async error => {
    // Say why: a blank window, a renderer error and a failed init look the same from outside.
    const windows = BrowserWindow.getAllWindows().map(window => window.webContents.getURL());
    const detail = S.win ? await evaluate(`window.agentApi ? window.agentApi.init().then(() => 'init ok', e => 'init failed: ' + e.message) : 'no agentApi'`).catch(e => `evaluate failed: ${e.message}`) : 'no window';
    const page = S.win ? await evaluate(`document.body.innerText.slice(0, 600)`).catch(() => '') : '';
    console.error('windows:', windows, '\ndetail:', detail, '\npage:', page, '\nconsole:', consoleLines.slice(-15));
    throw error;
  });
  assert.equal(S.state.agentMode, 'build');

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const endpoint = `http://127.0.0.1:${server.address().port}/v1`;
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'fixture-chat',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['fixture-chat'],revision:s.revision,makeDefault:true});return true;})()`);

  await evaluate(`(() => { window.__errors = []; window.agentApi.onError(e => window.__errors.push(e.message)); return true; })()`);
  // A fresh home shows the first-run setup over the app; leave it as a user would.
  await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Skip setup')?.click()`);
  await sleep(200);

  // The finish check sends a message of its own after a turn that edits without checking, which most
  // groups do on purpose. It is off here and turned on only by the group that tests it (`finish-check`).
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,finishCheck:false,addToRunningTurn:false,revision:s.revision});return true;})()`);

  // ---- Shared state and helpers ------------------------------------------------------------------
  // Chats and folders that several groups use. A group that needs one asks for the group that makes it
  // (see `group(name, needs, ...)` below), so a group can run alone.
  // (shared state lives on S)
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
  /**
   * Bring a Code chat to the front with its message box, from whatever page a group left open. A page
   * like Finance stays in front when the open chat changes (the user leaves it from the rail), so the
   * rail's Chats button is pressed first.
   */
  const showCodeChat = async name => {
    await evaluate(`document.querySelector('aside[aria-label="Workspaces"] button[aria-label="Chats"]')?.click(); true`);
    await api('setMode', 'build');
    await openChat(name);
    await idle();
    await waitFor(() => evaluate(`!!document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])')`), 'The Code chat has no message box');
  };
  const setComposer = value => evaluate(`(() => { const box = document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, ${JSON.stringify(value)}); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const composer = () => evaluate(`(() => { const box = document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])'); return { value: box.value, placeholder: box.placeholder }; })()`);
  const gitRun = (cwd, ...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
    assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
    return result.stdout.trim();
  };
  const toggleSelector = 'button[role="switch"][aria-label="Worktree"]';
  /** Where the dock layout of the Code chat `keptChat` is remembered. */
  const dockKey = () => `flexcrew.dock.v1.${S.keptChat}`;
  // "The dock exists" means it holds a pane. An open panel with nothing in it lists what to open and is not a dock.
  const dockExists = () => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] .dv-tab')`);
  // Open something in the panel beside the chat as a user does: open the panel from the edge button if it is
  // closed, then choose it from the list (empty panel) or from the + menu.
  const openInPanel = async label => {
    const panel = 'aside[aria-label="Docked panes"]';
    const shown = () => evaluate(`(() => { const p = document.querySelector('${panel}'); return !!p && !p.inert && getComputedStyle(p).visibility !== 'hidden'; })()`);
    if (!(await shown())) {
      assert.ok(await evaluate(`(() => { const b = document.querySelector('button[aria-label="Open side panel"]'); if (!b) return false; b.click(); return true; })()`), 'The closed panel offers an Open side panel button');
      await waitFor(shown, 'The side panel did not open');
    }
    if (await evaluate(`!document.querySelector('${panel} [aria-label="Open something"]')`)) {
      assert.ok(await evaluate(`(() => { const b = document.querySelector('${panel} button[aria-label="Open something in this panel"]'); if (!b) return false; b.click(); return true; })()`), `The open panel has neither a list nor a + button: ${await evaluate(`document.querySelector('${panel}')?.innerText.slice(0, 200)`)}`);
      await waitFor(() => evaluate(`!!document.querySelector('${panel} [role="menu"]')`), 'The + button did not open its menu');
    }
    assert.ok(await evaluate(`(() => { const b = [...document.querySelectorAll('${panel} [aria-label="Open something"] button, ${panel} [role="menu"] button')].find(b => b.textContent.trim().startsWith(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`), `The panel does not list ${label}`);
  };
  const docked = label => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="${label}"][data-docked="true"]')`);
  const setDock = panes => evaluate(`(() => { localStorage.removeItem(${JSON.stringify(`flexcrew.dock.open.v1.${S.keptChat}`)}); localStorage.setItem(${JSON.stringify(dockKey())}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ${JSON.stringify(panes)}, active: ${JSON.stringify(panes[0])} } })); })()`);

  // ---- Groups ---------------------------------------------------------------------------------------
  const registry = new Map();
  const finished = new Set();
  /** A group is a set of checks that can run alone: `needs` names the groups that leave behind what it uses. */
  const group = (name, needs, body) => {
    assert.ok(GROUP_NAMES.includes(name), `Unknown group ${name}`);
    registry.set(name, { needs, body });
  };
  /**
   * The groups to run for a selection: the selected ones and everything they need, always in the
   * order of a full run. A group pulled in as setup therefore runs where it always runs, never late
   * behind groups that would normally come after it (which it was not written to follow).
   */
  const groupsToRun = selected => {
    const wanted = new Set();
    const add = name => {
      if (wanted.has(name)) return;
      wanted.add(name);
      for (const need of registry.get(name).needs) {
        assert.ok(GROUP_NAMES.indexOf(need) < GROUP_NAMES.indexOf(name), `${name} needs ${need}, which must come before it in GROUP_NAMES`);
        add(need);
      }
    };
    selected.forEach(add);
    return GROUP_NAMES.filter(name => wanted.has(name));
  };
  const runGroup = async (name, asSetup = false) => {
    if (finished.has(name)) return;
    finished.add(name);
    const { body } = registry.get(name);
    const started = Date.now();
    say(`${asSetup ? '  (setup) ' : ''}${name}`);
    consoleLines.push(`--- group ${name} starts`);
    await body();
    // A group that leaves the window blank breaks every group after it, so say which one did.
    const blank = await evaluate(`document.body.innerText.trim().length === 0`).catch(() => true);
    if (blank) say(`  !! ${name} left the window blank`);
    say(`  … ${name} took ${((Date.now() - started) / 1000).toFixed(1)}s`);
  };

  group('deep-links', [], () => deepLinksGroup(t));

  group('terminal', ['deep-links'], () => terminalGroup(t));

  group('context', ['deep-links'], () => contextGroup(t));

  group('plan-modes', ['deep-links'], () => planModesGroup(t));

  group('auto-mode', ['deep-links'], () => autoModeGroup(t));

  group('spending', ['deep-links'], () => spendingGroup(t));

  group('file-pane', ['plan-modes'], () => filePaneGroup(t));

  group('changes-pane', ['plan-modes'], () => changesPaneGroup(t));

  group('code-review', ['changes-pane', 'file-pane'], () => codeReviewGroup(t));

  group('screenshots', ['deep-links'], () => screenshotsGroup(t));

  group('parallel', ['deep-links'], () => parallelGroup(t));

  group('parallel-modes', ['parallel'], () => parallelModesGroup(t));

  group('suggestions', ['deep-links'], () => suggestionsGroup(t));

  group('subagents', ['deep-links'], () => subagentsGroup(t));
  group('tools-on-demand', ['deep-links'], () => toolsOnDemandGroup(t));
  group('background-commands', ['deep-links'], () => backgroundCommandsGroup(t));
  group('steering', ['deep-links'], () => steeringGroup(t));
  group('finish-check', ['deep-links'], () => finishCheckGroup(t));
  group('memory', ['deep-links'], () => memoryGroup(t));
  group('allow-suggestions', ['deep-links'], () => allowSuggestionsGroup(t));

  group('worktree', ['deep-links'], () => worktreeGroup(t));

  group('specialist-worktree', ['worktree'], () => specialistWorktreeGroup(t));
  group('pull-request', ['parallel', 'worktree'], () => pullRequestGroup(t));

  group('other-chats', ['parallel', 'worktree'], () => otherChatsGroup(t));

  group('preview', ['deep-links'], () => previewGroup(t));

  group('test-results', ['deep-links'], () => testResultsGroup(t));

  group('terminal-isolation', ['terminal'], () => terminalIsolationGroup(t));

  group('new-chat', ['deep-links'], () => newChatGroup(t));

  group('race', ['worktree'], () => raceGroup(t));

  group('timeline', ['race'], () => timelineGroup(t));

  group('dock', ['timeline'], () => dockGroup(t));

  group('tasks', ['timeline'], () => tasksGroup(t));

  group('design-compare', ['deep-links'], () => designCompareGroup(t));

  group('remote', ['terminal'], () => remoteGroup(t));

  group('remote-chat', ['deep-links'], () => remoteChatGroup(t));
  group('server', ['deep-links'], () => serverGroup(t));

  group('skill-recorder', ['deep-links'], () => skillRecorderGroup(t));

  group('voice-tasks', ['parallel'], () => voiceTasksGroup(t));

  group('nested-session', ['deep-links'], () => nestedSessionGroup(t));

  group('side-chat', ['deep-links'], () => sideChatGroup(t));

  group('crew', ['deep-links'], () => crewGroup(t));

  group('tests-pane', ['timeline'], () => testsPaneGroup(t));

  group('pop-out', ['timeline'], () => popOutGroup(t));

  group('chat-window', ['timeline'], () => chatWindowGroup(t));

  group('cowork-chats', ['deep-links'], () => coworkChatsGroup(t));

  group('chat-list', ['timeline'], () => chatListGroup(t));
  // Not a check: takes the pictures the marketing site uses. Run it alone with --only marketing-captures.
  group('marketing-captures', ['deep-links'], () => marketingCapturesGroup(t));

  group('schedules', ['worktree'], () => schedulesGroup(t));

  group('sync', ['deep-links'], () => (S.cloud ? syncGroup(t) : undefined));
  group('real-cloud', ['deep-links'], () => realCloudGroup(t));
  group('layout', ['deep-links'], () => layoutGroup(t));

  group('text-fit', ['deep-links'], () => textFitGroup(t));
  group('small-window', ['deep-links'], () => smallWindowGroup(t));
  group('accessibility', ['deep-links'], () => accessibilityGroup(t));
  group('incognito', ['deep-links'], () => incognitoGroup(t));
  group('research', ['deep-links'], () => researchGroup(t));

  group('project-pane', ['deep-links'], () => projectPaneGroup(t));
  group('side-panel', ['deep-links'], () => sidePanelGroup(t));
  group('browser-control', ['deep-links'], () => browserControlGroup(t));

  /** What a group file gets: the shared state and the harness helpers above (`code-workspace/<name>.mjs`). */
  const t = {
    S, BrowserWindow, activity, api, captureScale, clickButton, clipboard, composer, desktop,
    desktopCapturer, dialogs, dockExists, openInPanel, dockKey, docked, endpoint, evaluate, gitRun,
    hello, home, idle, ipcMain, modeOf, nativeImage, openChat, openLink,
    planned, project, refused, requestHistories, requestModels, requestTools, say, setComposer, setDock, setLimits,
    shot, showCodeChat, sideReplies, sleep, step, systemPreferences, systemPrompts, textFit, toggleSelector, toolResults,
    userPrompts, waitFor,
  };

  for (const name of GROUP_NAMES) if (!registry.has(name)) throw new Error(`Group ${name} is not defined`);
  for (const name of groupsToRun(SELECTED)) await runGroup(name, !SELECTED.includes(name));
  say(SELECTED.length === GROUP_NAMES.length ? 'Code workspace: all checks passed.' : `Code workspace: ${SELECTED.join(', ')} passed.`);
  await leave(0);
} catch (error) {
  console.error(error);
  // Context for a failed check: what the agent was told, what is on screen, and renderer errors.
  console.error('tool results:', toolResults.slice(-4), '\nscript left:', S.script);
  if (S.win) console.error('state:', await evaluate(`window.agentApi.getState().then(s => ({ processing: s.processing, mode: s.permissionMode, tail: s.messages.slice(-4).map(m => [m.role, m.kind, String(m.content).slice(0, 160)]) }))`).catch(() => ''), '\nerrors:', await evaluate('window.__errors').catch(() => ''), '\ndialog:', await evaluate(`document.querySelector('[role="dialog"]')?.innerText.slice(0, 300)`).catch(() => ''));
  if (S.win) console.error('rail:', await evaluate(`JSON.stringify({ rail: Array.from(document.querySelectorAll('aside[aria-label="Workspaces"] button')).map(b => b.getAttribute('aria-label') || b.title), activity: null })`).catch(error => String(error)), 'activity:', await evaluate('window.agentApi.getSessionActivity().then(a => JSON.stringify(a))').catch(error => String(error)), '\n');
  if (S.win) console.error('body:', await evaluate(`document.body.innerHTML.length + ' ' + document.body.innerHTML.slice(0, 600)`).catch(error => String(error)), '\n');
  if (S.win) console.error('page:', await evaluate('document.body.innerText.slice(-700)').catch(() => ''), '\nconsole:', consoleLines.slice(-40));
  await leave(1);
}
