/** Exercise real Electron onboarding and turns against offline CLI fixtures. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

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
      'const emit = value => console.log(JSON.stringify(value));\n' + body,
      { mode: 0o700 });
    fixture('codex', `
      const prompt = fs.readFileSync(0, 'utf8');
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
    console.log('Local agent smoke passed: onboarding, four CLI protocols, provider switching, image restore and Stop.');
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
}
