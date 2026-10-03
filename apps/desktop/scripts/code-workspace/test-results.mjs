import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `test-results` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function testResults(t) {
  const { S, evaluate, shot, step, toolResults, waitFor } = t;
  // ---- Test results as a card -------------------------------------------------------------------
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  S.previewRoot = (await evaluate('window.agentApi.getState()')).projectRoot;
  writeFileSync(join(S.previewRoot, 'tap-tests.js'), `console.log('TAP version 13\\n1..2\\nok 1 - adds\\nnot ok 2 - divides\\n  ---\\n  message: expected 2 to equal 1\\n  at: src/math.test.js:8:5\\n  ...'); process.exit(1);`);
  writeFileSync(join(S.previewRoot, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { test: 'node tap-tests.js' } }));
  toolResults.length = 0;
  S.script = [{ tool: 'run_tests', args: {} }, 'One test fails.'];
  await evaluate(`window.agentApi.sendMessage('run the tests')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The test turn did not end', 60000);
  assert.ok(toolResults.some(r => r.includes('Tests: 1 failed, 1 passed') && r.includes('src/math.test.js:8 divides')), `run_tests must report the failure with file and line: ${toolResults.join(' | ').slice(0, 500)}`);
  await waitFor(() => evaluate(`[...document.querySelectorAll('section[aria-label="Review findings"]')].some(card => card.innerText.includes('Test failed: divides') && card.innerText.includes('src/math.test.js:8'))`), 'The failed test did not appear as a card');
  await shot('test-failures-card');
  step('tests: run_tests reads the results and shows each failed test as a card with file and line');
  // "Run failed again" sends an ordinary message; the agent then runs the named package script.
  toolResults.length = 0;
  S.script = [{ tool: 'run_tests', args: { name: 'test' } }, 'Still one failure.'];
  await evaluate(`[...document.querySelectorAll('section[aria-label="Review findings"] button')].find(b => b.textContent.trim() === 'Run failed again').click()`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The rerun turn did not end', 60000);
  assert.ok(await evaluate(`document.body.innerText.includes('Run only this failed test again')`), 'The rerun request must appear as a message from the user');
  assert.ok(toolResults.some(r => r.includes('Tests: 1 failed, 1 passed')), 'The named test command must run');
  step('tests: Run failed again asks the assistant to run just the failures');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
}
