import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `preview` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function preview(t) {
  const { S, evaluate, step, toolResults, waitFor } = t;
  // ---- Dev-server preview ------------------------------------------------------------------------
  S.previewRoot = (await evaluate('window.agentApi.getState()')).projectRoot;
  mkdirSync(join(S.previewRoot, '.flexcrew'), { recursive: true });
  writeFileSync(join(S.previewRoot, 'preview-server.js'), `require('http').createServer((q, r) => r.end('ok')).listen(process.env.PORT, '127.0.0.1', () => console.log('listening-' + process.env.PORT));`);
  writeFileSync(join(S.previewRoot, '.flexcrew', 'launch.json'), JSON.stringify({ configurations: [{ name: 'web', command: 'node', args: ['preview-server.js'] }] }));
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  toolResults.length = 0;
  S.script = [{ tool: 'preview_start', args: { name: 'web' } }, { tool: 'preview_logs', args: { name: 'web' } }, 'Started and checked the preview.'];
  await evaluate(`window.agentApi.sendMessage('start the dev server')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The preview turn did not end', 40000);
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
  S.script = [{ tool: 'preview_start', args: { name: 'web' } }, { tool: 'preview_stop', args: { name: 'web' } }, 'Started and stopped again.'];
  await evaluate(`window.agentApi.sendMessage('start it again and stop it')`);
  await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The second preview turn did not end', 40000);
  assert.ok(toolResults.some(r => r.includes('[OK] Stopped "web"')), 'preview_stop must stop it');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  step('preview: a dev server from .flexcrew/launch.json starts on a port FlexCrew chose, its output is readable, and it stops');
}
