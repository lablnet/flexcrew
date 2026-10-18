/** Exercise real Electron onboarding and turns against offline CLI fixtures. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jxioAAAAASUVORK5CYII=';
if (!process.versions.electron) {
  if (process.platform === 'win32') throw new Error('This fixture requires POSIX executables.');
  const { default: electron } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'flexcrew-local-agents-test-'));
  try {
    const bin = join(home, 'bin');
    mkdirSync(bin);
    const fixture = (name, body) => writeFileSync(join(bin, name),
      '#!' + process.execPath + '\n' +
      'const fs = require("node:fs"); const assert = require("node:assert/strict");\n' +
      'if (process.argv.includes("--help")) { console.log("--json --output-format"); process.exit(0); }\n' +
      'const emit = value => console.log(JSON.stringify(value));\n' +
      'Promise.resolve().then(async () => {\n' + body +
      '\n}).catch(error => { fs.appendFileSync(process.env.FLEXCREW_HOME + "/fixture-error.log", error.stack + "\\n"); process.exitCode = 1; });',
      { mode: 0o700 });
    const mcpClient = `
      let session;
      let rpcId = 0;
      async function rpc(method, params) {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
            ...(session ? { 'Mcp-Session-Id': session, 'MCP-Protocol-Version': '2025-03-26' } : {}),
          },
          body: JSON.stringify({ jsonrpc: '2.0', ...(method.startsWith('notifications/') ? {} : { id: ++rpcId }), method, params }),
        });
        assert(response.ok, method + ' failed with HTTP ' + response.status + ': ' + (response.ok ? '' : await response.text()));
        session ??= response.headers.get('mcp-session-id');
        if (response.status === 202) return;
        const payload = await response.json();
        assert(!payload.error, JSON.stringify(payload.error));
        return payload.result;
      }
      await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } });
      await rpc('notifications/initialized', {});
      assert.equal((await fetch(url, { headers: { Origin: 'https://example.test' } })).status, 404);
      assert.equal((await fetch(new URL('/mcp/invalid', url))).status, 404);
      const listed = await rpc('tools/list', {});
      const names = listed.tools.map(tool => tool.name);
      async function call(name, args = {}) {
        const result = await rpc('tools/call', { name, arguments: args });
        return result.content[0].text;
      }
      async function exercise(prompt) {
        const marker = [...prompt.matchAll(/Test MCP (chat|cowork|build|design|finance|datahub|stop|shell)/g)].at(-1)?.[1];
        if (!marker) return false;
        const checks = {
          chat: ['system_info', 'read_file', {}, 'System Properties'],
          cowork: ['read_file', 'run_shell', { path: 'fixture.txt' }, 'workspace evidence'],
          build: ['write_file', 'finance_analyze', { path: 'created.txt', content: 'approved write' }, 'Wrote'],
          design: ['read_design_canvas', 'run_shell', {}, 'artboards'],
          finance: ['finance_analyze', 'read_file', { operation: 'transactions' }, 'Test sale'],
          datahub: ['list_datasets', 'run_shell', {}, 'datasets'],
          stop: ['write_file', 'finance_analyze', { path: 'interrupted.txt', content: 'must not write' }, 'DENIED'],
          shell: ['run_shell', 'finance_analyze', { command: 'touch active-shell.txt; sleep 30; touch finished-shell.txt' }, 'interrupted'],
        };
        const [tool, blocked, args, expected] = checks[marker];
        assert(names.includes(tool), names.join(','));
        assert(!names.includes(blocked), names.join(','));
        const unavailable = await rpc('tools/call', { name: blocked, arguments: {} });
        assert.equal(unavailable.isError, true);
        if (marker === 'finance') assert.deepEqual(names.sort(), ['ask_multiple_choice', 'finance_analyze', 'finance_propose_edit']);
        if (marker === 'datahub') {
          assert(names.includes('datahub_browser'));
          // Exercise native browser access without depending on a visible compositor in the test environment.
          const snapshot = await rpc('tools/call', { name: 'datahub_browser', arguments: { action: 'snapshot' } });
          assert(!snapshot.isError, JSON.stringify(snapshot.content));
          assert(snapshot.content[0].text.includes('DataHub CLI fixture'), snapshot.content[0].text);
        }
        if (marker === 'stop') fs.writeFileSync(process.env.FLEXCREW_HOME + '/stop-url', url);
        const text = await call(tool, args);
        assert(text.includes(expected), text);
        if (marker === 'build') {
          const file = await call('read_file', { path: 'fixture.txt' });
          assert(file.includes('full tool output ends here'), file);
        }
        return 'MCP ' + marker + ' verified';
      }
    `;
    fixture('codex', `
      const prompt = fs.readFileSync(0, 'utf8');
      const config = process.argv[process.argv.indexOf('-c') + 1];
      assert(config.includes('default_tools_approval_mode="approve"'));
      assert(config.includes('tool_timeout_sec=900'));
      assert.equal(process.argv[process.argv.indexOf('--sandbox') + 1], 'read-only');
      assert(!process.argv.includes('--dangerously-bypass-approvals-and-sandbox'));
      const url = config.match(/url="([^"]+)"/)[1];
      ${mcpClient}
      if (prompt.includes('Side question about cowork')) {
        assert(prompt.includes('MCP cowork verified'), 'Main conversation context was missing');
        assert(names.includes('read_file') && !names.includes('write_file'));
        assert((await call('read_file', { path: 'fixture.txt' })).includes('workspace evidence'));
        if (prompt.includes('Second side question')) {
          assert(prompt.includes('Side workspace reply'), 'Side conversation context was missing');
        } else {
          fs.writeFileSync('outputs/side-preview.png', Buffer.from(${JSON.stringify(png)}, 'base64'));
        }
        emit({ type: 'item.completed', item: { type: 'agent_message', text: 'Side workspace reply' } });
        return;
      }
      const exercised = await exercise(prompt);
      if (exercised) {
        if (exercised === 'MCP build verified') {
          emit({ type: 'item.completed', item: { type: 'agent_message', text: 'Build notes retained' } });
        }
        emit({ type: 'item.completed', item: { type: 'agent_message', text: exercised } });
        return;
      }
      assert(prompt.includes('Describe the attachment'));
      assert.equal(process.env.OPENAI_API_KEY, undefined);
      const file = process.argv[process.argv.indexOf('--image') + 1];
      assert.equal(fs.readFileSync(file).toString('base64'), ${JSON.stringify(png)});
      fs.writeFileSync('outputs/generated.png', Buffer.from(${JSON.stringify(png)}, 'base64'));
      emit({ type: 'item.completed', item: { type: 'agent_message', text: 'Codex fixture reply' } });
    `);
    fixture('claude', `
      const input = JSON.parse(fs.readFileSync(0, 'utf8'));
      const blocks = input.message.content;
      const config = JSON.parse(process.argv[process.argv.indexOf('--mcp-config') + 1]);
      const url = config.mcpServers.flexcrew.url;
      assert.equal(process.env.MCP_TOOL_TIMEOUT, '900000');
      ${mcpClient}
      const exercised = await exercise(blocks[0].text);
      if (exercised) {
        emit({ type: 'result', result: exercised });
        return;
      }
      assert(blocks[0].text.includes('Codex fixture reply'));
      if (blocks[0].text.includes('Stop this run')) { setInterval(() => {}, 1000); }
      else {
        assert.equal(blocks[1].source.data, ${JSON.stringify(png)});
        emit({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Claude ' } } });
        emit({ type: 'result', result: 'Claude fixture reply' });
      }
    `);
    fixture('agent', `
      assert(process.argv.at(-1).includes('Claude fixture reply'));
      emit({ type: 'assistant', message: { content: [{ type: 'text', text: 'Do not repeat this draft' }] } });
      emit({ type: 'result', result: 'Cursor fixture reply' });
    `);
    fixture('agy', `
      const input = JSON.parse(fs.readFileSync(0, 'utf8'));
      assert(input.message.content.includes('Cursor fixture reply'));
      emit({ event: 'step_update', step_update: { step_type: 'agent_response', text_delta: 'Antigravity ' } });
      emit({ event: 'result', result: { status: 'SUCCESS', response: 'Antigravity fixture reply' } });
    `);
    const entry = join(home, 'entry.cjs');
    writeFileSync(entry, `const {app}=require('electron');app.setPath('userData',${JSON.stringify(join(home, 'electron'))});app.whenReady().then(()=>import(${JSON.stringify(import.meta.url)})).catch(error=>{console.error(error);app.exit(1)});`);
    const result = spawnSync(electron, [entry], {
      cwd: desktop, stdio: 'inherit', timeout: 60_000,
      env: { ...process.env, FLEXCREW_HOME: home, PATH: bin + delimiter + process.env.PATH, OPENAI_API_KEY: 'fixture-must-not-be-inherited' },
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally { rmSync(home, { recursive: true, force: true }); }
} else {
  const { app, BrowserWindow } = await import('electron');
  try {
    await import(pathToFileURL(resolve(desktop, 'out/main/index.js')).href);
    const deadline = Date.now() + 15_000;
    let window;
    while (Date.now() < deadline) {
      window = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('index.html'));
      if (window && !window.webContents.isLoading() && await window.webContents.executeJavaScript('!!document.querySelector("summary") && document.body.innerText.includes("Welcome to FlexCrew")')) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert(window, 'The desktop did not initialize');
    const evaluate = source => window.webContents.executeJavaScript(source);
    async function waitFor(source, message) {
      const until = Date.now() + 8000;
      while (!await evaluate(source)) {
        assert(Date.now() < until, message);
        await new Promise(resolve => setTimeout(resolve, 30));
      }
    }
    assert(await evaluate('document.body.innerText.includes("Use an installed agent")'));
    const scan = await evaluate('window.agentApi.detectLocalAgents()');
    assert.equal(scan.agents.filter(item => item.path).length, 4);

    // Connect through the first-run control, then use the same API as the composer.
    await evaluate(`document.querySelector('summary').click()`);
    const button = '[...document.querySelectorAll("button")].find(button => button.textContent === "Use this CLI" && !button.disabled)';
    while (!await evaluate(`!!(${button})`)) {
      assert(Date.now() < deadline, 'The CLI setup control did not become ready');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    await evaluate(`${button}.click()`);
    while ((await evaluate('window.agentApi.getSettings()')).defaultProvider !== 'codex-cli') {
      assert(Date.now() < deadline, 'Onboarding did not save the local agent');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal((await evaluate('window.agentApi.getSettings()')).needsSetup, false);
    const workspace = join(process.env.FLEXCREW_HOME, 'workspace');
    mkdirSync(workspace);
    writeFileSync(join(workspace, 'fixture.txt'), 'workspace evidence\n' + 'x'.repeat(800) + '\nfull tool output ends here');
    await evaluate('window.agentApi.setMode("chat")');
    const image = JSON.stringify([{ name: 'test.png', mimeType: 'image/png', kind: 'image', data: png }]);
    const turn = async (prompt, expected, attachments = '[]') => {
      const state = await evaluate(`window.agentApi.sendMessage(${JSON.stringify(prompt)}, ${attachments})`);
      const reply = state.messages.filter(message => message.role === 'assistant').at(-1);
      assert.equal(reply?.content, expected);
      return reply;
    };
    const codex = await turn('Describe the attachment', 'Codex fixture reply', image);
    assert.equal(codex.model, 'codex-cli:default');
    assert.equal(codex.attachments?.[0].name, 'generated.png');
    await evaluate('window.agentApi.connectLocalAgent("claude-cli")');
    await turn('Describe the second attachment', 'Claude fixture reply', image);
    const stopped = evaluate('window.agentApi.sendMessage("Stop this run")');
    await new Promise(resolve => setTimeout(resolve, 150));
    await evaluate('window.agentApi.interrupt()');
    await stopped;
    await evaluate('window.agentApi.connectLocalAgent("cursor-cli")');
    await turn('Continue in Cursor', 'Cursor fixture reply');
    await evaluate('window.agentApi.connectLocalAgent("antigravity-cli")');
    await turn('Continue in Antigravity', 'Antigravity fixture reply');
    const restored = await evaluate('window.agentApi.getState().then(state => window.agentApi.switchSession(state.sessionName))');
    const savedReply = restored.messages.find(message => message.content === 'Codex fixture reply');
    assert.equal(savedReply?.attachments?.[0].name, 'generated.png');
    await evaluate('window.agentApi.connectLocalAgent("codex-cli")');
    await turn('Test MCP chat', 'MCP chat verified');
    await evaluate(`window.agentApi.onApprovalNeeded(event => {
      window.lastApproval = event;
      if (event.type === 'dir_create' || event.details.includes('created.txt') || event.details.includes('active-shell.txt')) window.agentApi.approve(event.id, 'once');
    }); true`);
    await evaluate(`window.agentApi.setCoworkWorkspace(${JSON.stringify(workspace)})`);
    await turn('Test MCP cowork', 'MCP cowork verified');
    const sidePanel = 'document.querySelector("#side-chat-panel")';
    // Side Chat is a tab of the panel beside the chat: open the panel from the edge button, then choose it from the list.
    await waitFor(`!!document.querySelector('button[aria-label="Open side panel"]')`, 'Cowork is missing the button that opens the side panel');
    await evaluate(`document.querySelector('button[aria-label="Open side panel"]').click()`);
    await waitFor(`!!document.querySelector('aside[aria-label="Docked panes"] [aria-label="Open something"]')`, 'The side panel did not list what to open');
    await evaluate(`[...document.querySelectorAll('aside[aria-label="Docked panes"] [aria-label="Open something"] button')].find(b => b.textContent.trim().startsWith('Side chat')).click()`);
    await waitFor(`!!(${sidePanel}) && (${sidePanel}).offsetWidth > 0`, 'Side Chat did not open');
    const askFromPanel = async (text, count) => {
      await evaluate(`(() => {
        const input = document.querySelector('#side-chat-panel textarea');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(text)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await waitFor('!!document.querySelector("#side-chat-panel button[type=submit]:enabled")', 'Side composer did not enable Send');
      await evaluate('document.querySelector("#side-chat-panel button[type=submit]").click()');
      await waitFor(`(${sidePanel}).innerText.split('Side workspace reply').length === ${count + 1} &&
        !document.querySelector('#side-chat-panel [aria-label="Stop side chat reply"]')`, 'Side reply did not finish');
    };
    await askFromPanel('Side question about cowork', 1);
    assert(await evaluate(`!!(${sidePanel}).querySelector('img[src^="data:image/png;base64,"]')`));
    await evaluate('document.querySelector(\'[aria-label="Close side chat"]\').click()');
    await evaluate(`(${launcher}).click()`);
    await askFromPanel('Second side question', 2);
    const primary = await evaluate('window.agentApi.getState()');
    assert(!primary.messages.some(message => /side question|Side workspace reply/i.test(message.content)));
    assert(!(await evaluate('window.agentApi.listSessions()')).some(entry => entry.name.startsWith('side-')));
    await evaluate('document.querySelector(\'[aria-label="New side chat"]\').click()');
    await waitFor(`(${sidePanel}).innerText.includes('Follow a thought')`, 'New side chat did not clear the draft');
    await evaluate('document.querySelector(\'[aria-label="Close side chat"]\').click()');
    const restoredPrimary = await evaluate(`window.agentApi.switchSession(${JSON.stringify(primary.sessionName)})`);
    assert(!restoredPrimary.messages.some(message => /side question|Side workspace reply/i.test(message.content)));

    const checkSideTurn = async (prompt, expected) => {
      await waitFor(`!!(${launcher}) && (${launcher}).offsetWidth > 0`, 'Workspace is missing the Side Chat launcher');
      const before = await evaluate('window.agentApi.getState()');
      const events = await evaluate(`(async () => {
        const id = crypto.randomUUID();
        const events = [];
        const unsubscribe = window.agentApi.onSideChatUpdate(event => {
          if (event.id === id) events.push(event);
        });
        try {
          await window.agentApi.sendSideChat({ id, sessionName: ${JSON.stringify(before.sessionName)},
            projectRoot: ${JSON.stringify(before.projectRoot)}, text: ${JSON.stringify(prompt)} });
          return events;
        } finally { unsubscribe(); await window.agentApi.discardSideChat(id); }
      })()`);
      assert(events.some(event => event.type === 'message' && event.message.role === 'assistant' &&
        event.message.content.includes(expected)), JSON.stringify(events));
      const after = await evaluate('window.agentApi.getState()');
      assert.deepEqual(after.messages.map(({ role, content }) => [role, content]),
        before.messages.map(({ role, content }) => [role, content]));
    };
    await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(workspace)})`);
    await evaluate('window.agentApi.setPermissionMode("ask")');
    await turn('Test MCP build', 'Build notes retained\n\nMCP build verified');
    await checkSideTurn('Test MCP build', 'MCP build verified');
    assert.equal(readFileSync(join(workspace, 'created.txt'), 'utf8'), 'approved write');
    function checkBuildHistory(state) {
      const start = state.messages.findIndex(message => message.content === 'Test MCP build');
      assert(start >= 0);
      const [write, diff, read, output, reply] = state.messages.slice(start + 1);
      assert.equal(write.role, 'activity', JSON.stringify(state.messages.map(({ role, content }) => [role, content.slice(0, 75)])));
      assert.match(write.content, /created\.txt/);
      assert.equal(diff.kind, 'diff');
      assert.equal(read.role, 'activity');
      assert.match(read.content, /fixture\.txt/);
      assert.equal(output.kind, 'output');
      assert.match(output.content, /full tool output ends here/);
      assert.equal(reply.content, 'Build notes retained\n\nMCP build verified');
    }
    checkBuildHistory(await evaluate('window.agentApi.getState()'));
    checkBuildHistory(await evaluate('window.agentApi.getState().then(state => window.agentApi.switchSession(state.sessionName))'));
    const readOutputButton = `[...document.querySelectorAll('.tool-output-header')].find(button => button.textContent.includes('fixture.txt'))`;
    while (!await evaluate(`!!(${readOutputButton})`)) {
      assert(Date.now() < deadline, 'The restored tool output did not appear in chat');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    await evaluate(`if ((${readOutputButton}).getAttribute('aria-expanded') === 'false') (${readOutputButton}).click()`);
    assert(await evaluate(`[...document.querySelectorAll('.tool-output-body')].some(body => body.textContent.includes('full tool output ends here'))`));
    const sideStopId = 'side-stop-fixture';
    const sidePending = evaluate(`(async () => {
      window.lastApproval = undefined;
      const { sessionName, projectRoot } = await window.agentApi.getState();
      await window.agentApi.sendSideChat({ id: ${JSON.stringify(sideStopId)}, sessionName, projectRoot, text: 'Test MCP stop' });
    })()`);
    await waitFor('window.lastApproval?.details.includes("interrupted.txt")', 'Side Chat did not request tool approval');
    await assert.rejects(evaluate('window.agentApi.setMode("design")'), /Stop Side Chat/);
    assert.equal((await evaluate('window.agentApi.interrupt()')).processing, true);
    await evaluate(`window.agentApi.stopSideChat(${JSON.stringify(sideStopId)})`);
    await sidePending;
    assert(!existsSync(join(workspace, 'interrupted.txt')));
    assert(!(await evaluate('window.agentApi.getState()')).messages.some(message => message.content === 'Test MCP stop'));
    await evaluate('window.lastApproval = undefined; true');
    const pending = evaluate('window.agentApi.sendMessage("Test MCP stop")');
    while (!await evaluate('window.lastApproval?.details.includes("interrupted.txt")')) {
      await Promise.race([pending.then(() => { throw new Error('Turn ended before tool approval'); }), new Promise(resolve => setTimeout(resolve, 50))]);
    }
    await assert.rejects(evaluate('window.agentApi.setMode("design")'), /CLI turn/);
    const url = readFileSync(join(process.env.FLEXCREW_HOME, 'stop-url'), 'utf8');
    await evaluate('window.agentApi.interrupt()');
    const interrupted = await pending;
    const stopIndex = interrupted.messages.findIndex(message => message.content === 'Test MCP stop');
    assert(stopIndex >= 0);
    assert(interrupted.messages.slice(stopIndex + 1).some(message =>
      message.kind === 'output' && message.content === 'Tool interrupted before it could run.'));
    assert(!existsSync(join(workspace, 'interrupted.txt')));
    await assert.rejects(fetch(url));
    checkBuildHistory(await evaluate('window.agentApi.getState()'));
    const shell = evaluate('window.agentApi.sendMessage("Test MCP shell")');
    while (!existsSync(join(workspace, 'active-shell.txt'))) {
      await Promise.race([shell.then(() => { throw new Error('The approved shell command did not start'); }), new Promise(resolve => setTimeout(resolve, 50))]);
    }
    await evaluate('window.agentApi.interrupt()');
    await Promise.race([shell, new Promise((_, reject) => setTimeout(() => reject(new Error('Stop did not cancel the active shell command')), 5000))]);
    assert(!existsSync(join(workspace, 'finished-shell.txt')));
    await evaluate('window.agentApi.connectLocalAgent("claude-cli")');
    await evaluate(`window.agentApi.setDesignWorkspace(${JSON.stringify(workspace)})`);
    await turn('Test MCP design', 'MCP design verified');
    await checkSideTurn('Test MCP design', 'MCP design verified');
    const saved = await evaluate(`window.agentApi.saveFinanceWorkspace({
      name: 'Test workspace', source: 'fixture.csv', data: { currency: 'USD',
        records: [{sourceRow: 2, date: '2026-01-01', description: 'Test sale', category: 'Sales', type: 'income', amount: 10000}],
        duplicateRows: [] }, budgets: [], scenarios: []
    })`);
    await evaluate(`window.agentApi.selectFinanceWorkspace(${JSON.stringify(saved.id)})`);
    const finance = await evaluate(`window.agentApi.askFinance(${JSON.stringify(saved.id)}, ${saved.revision}, 'Test MCP finance')`);
    assert.equal(finance.messages.filter(message => message.role === 'assistant').at(-1)?.content, 'MCP finance verified');
    await checkSideTurn('Test MCP finance', 'MCP finance verified');
    await evaluate(`[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'DataHub').click()`);
    await waitFor('window.agentApi.getState().then(state => state.agentMode === "datahub")', 'DataHub did not open');
    const site = createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>DataHub CLI fixture</h1>'));
    await new Promise(resolve => site.listen(0, '127.0.0.1', resolve));
    const session = JSON.stringify((await evaluate('window.agentApi.getState()')).sessionName);
    try {
      await evaluate(`window.agentApi.dataHubBrowserBounds(${session}, { x: 30, y: 30, width: 480, height: 320 })`);
      await evaluate(`window.agentApi.dataHubBrowserOpen(${session}, "http://127.0.0.1:${site.address().port}")`);
      await evaluate(`window.agentApi.dataHubBrowserControl(${session}, "resume")`);
      await turn('Test MCP datahub', 'MCP datahub verified');
      await checkSideTurn('Test MCP datahub', 'MCP datahub verified');
    } finally {
      await evaluate(`window.agentApi.dataHubBrowserControl(${session}, "close")`);
      site.close();
      site.closeAllConnections();
    }
    console.log('Local agent smoke passed: four CLI protocols, mode tools, approvals, Stop, and isolated Side Chat context and previews.');
    app.exit(0);
  } catch (error) {
    console.error(error);
    const log = join(process.env.FLEXCREW_HOME, 'fixture-error.log');
    if (existsSync(log)) console.error(readFileSync(log, 'utf8'));
    app.exit(1);
  }
}
