import assert from 'node:assert/strict';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `tests-pane` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function testsPane(t) {
  const { S, docked, evaluate, idle, openChat, setDock, shot, step, waitFor } = t;
  // ---- Tests pane: the user runs the project's tests, sees the failures, asks for a fix ---------------
  await openChat(S.keptChat);
  const testRoot = (await evaluate('window.agentApi.getState()')).projectRoot;
  const fixtureFiles = ['tests-pane-tap.js', 'package.json'].map(name => join(testRoot, name));
  const hadPackage = existsSync(join(testRoot, 'package.json'));
  assert.equal(hadPackage, false, 'This check writes its own package.json');
  writeFileSync(join(testRoot, 'tests-pane-tap.js'), `console.log('TAP version 13\\n1..2\\nok 1 - adds\\nnot ok 2 - divides\\n  ---\\n  message: expected 2 to equal 1\\n  at: src/math.test.js:8:5\\n  ...'); process.exit(1);`);
  writeFileSync(join(testRoot, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { test: 'node tests-pane-tap.js' } }));
  try {
    await setDock(['tests']);
    await openChat(S.forked.sessionName);
    await openChat(S.keptChat);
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
    S.script = ['Looking at it.'];
    await evaluate(`[...${pane()}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Fix this one').click()`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.some(m => m.role === 'user' && String(m.content).includes('divides')), 'Fix this one did not send a message to the chat');
    await idle();
    // The run belongs to its chat: another chat sees nothing of it, and it cannot start there.
    await openChat(S.forked.sessionName);
    assert.equal((await evaluate('window.agentApi.testRunState()')).status, 'idle', 'Another chat must not see this run');
    await evaluate(`window.agentApi.newSession('chat')`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'chat', 'A plain chat did not open');
    assert.ok(await evaluate(`window.agentApi.runTests().then(() => false, e => /Code chats/.test(e.message))`), 'A chat that is not a Code chat cannot run tests');
    assert.ok(await evaluate(`window.agentApi.runTests(5).then(() => false, e => /Invalid test name|Open|Code/.test(e.message))`));
    await openChat(S.keptChat);
    assert.equal((await evaluate('window.agentApi.testRunState()')).status, 'failed', 'Coming back shows the last run');
    step('tests pane: run the project tests from the pane, see the failed test with file and line, fix it through the chat, and the run stays with its chat');
  } finally {
    for (const file of fixtureFiles) rmSync(file, { force: true });
    await setDock([]);
  }
}
