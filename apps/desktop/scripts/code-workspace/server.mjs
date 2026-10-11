import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The `server` group of the Code workspace real-app test (`../test-code-workspace.mjs`): Server mode
 * (`docs/server-agent.md`). A fake `ssh` (first on PATH) runs the remote command with a local shell,
 * with HOME set to a folder of its own, so that folder is the "machine's" home. It is a shell script,
 * so the group runs on macOS and Linux only.
 */
export default async function server(t) {
  const { S, api, evaluate, refused, shot, step, toolResults, waitFor, composer } = t;
  // The fake ssh is a shell script, which Windows cannot start without a shell: there only the parts
  // that need no machine run (the picker and refusing an unknown machine).
  const fakeSsh = process.platform !== 'win32';
  const shimDir = mkdtempSync(join(tmpdir(), 'fake-ssh-server-'));
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'server-home-')));
  if (fakeSsh) writeFileSync(join(shimDir, 'ssh'), `#!/bin/sh\nwhile [ "$1" != "--" ]; do shift; done\nshift\nshift\nHOME=${home} exec sh -c "$1"\n`, { mode: 0o755 });
  const originalPath = process.env.PATH;
  process.env.PATH = `${shimDir}:${originalPath}`;
  writeFileSync(join(home, 'app.env'), 'PORT=3000\nDB_PASSWORD=hunter2\n');
  writeFileSync(join(home, 'app.log'), 'started\n');
  try {
    const [machine] = await api('saveRemoteMachine', { kind: 'ssh', name: 'Fake server', host: 'fake-server.example.com', user: 'deploy' });

    // A Server chat without a machine shows the picker instead of the message box.
    await api('setMode', 'server');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'server', 'Server mode did not open');
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Choose a machine"]')`), 'The machine picker did not show');
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Start a Server chat on Fake server"]')`), 'The picker does not list the saved machine');
    await shot('server-picker');
    assert.match(await refused('startServerChat', 'conn-deadbeef'), /no longer saved/);
    if (!fakeSsh) {
      await api('deleteRemoteMachine', machine.id);
      step('server: the machine picker of a new Server chat (the rest needs the fake ssh, which does not run on Windows)');
      return;
    }

    const started = await api('startServerChat', machine.id);
    assert.deepEqual(started.remote, { machine: 'Fake server', folder: home }, 'The chat works in the home folder on the machine');
    assert.equal(started.agentMode, 'server');
    await waitFor(() => evaluate(`!document.querySelector('[aria-label="Choose a machine"]')`), 'The picker stayed after the chat started');

    // Every change asks; this check approves all but a restart.
    await evaluate(`window.__serverApprovals = []; window.__stopServerApprovals = window.agentApi.onApprovalNeeded(request => { window.__serverApprovals.push({ type: request.type, details: request.details }); window.agentApi.approve(request.id, request.details.startsWith('Restart') ? 'deny' : 'once'); }); true`);
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    toolResults.length = 0;
    S.script = [
      { tool: 'server_read_file', args: { path: join(home, 'app.env') } },
      { tool: 'server_write_file', args: { path: join(home, 'app.env'), edits: [{ find: 'PORT=3000', replace: 'PORT=8080' }] } },
      { tool: 'server_service', args: { action: 'restart', service: 'nginx' } },
      { tool: 'server_logs', args: { file: join(home, 'app.log'), pattern: 'start' } },
      { tool: 'server_watch_logs', args: { action: 'add', file: join(home, 'app.log'), phrases: ['out of memory'], every_minutes: 5 } },
      'Looked after the server.',
    ];
    await evaluate(`window.agentApi.sendMessage('look after the server')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The Server turn did not end', 90000);
    const told = toolResults.join('\n');
    assert.ok(told.includes('DB_PASSWORD=[hidden]') && !told.includes('hunter2'), `Secrets are masked before the model sees them: ${told.slice(0, 300)}`);
    assert.equal(readFileSync(join(home, 'app.env'), 'utf8'), 'PORT=8080\nDB_PASSWORD=hunter2\n', 'The edit landed and kept the hidden value');
    assert.ok(readdirSync(join(home, '.flexcrew-backups')).some(name => name.includes('app.env.')), 'The previous version is kept in the backup folder');
    assert.deepEqual(readdirSync(home).filter(name => name.startsWith('app.env')), ['app.env'], 'Nothing is left beside the file');
    assert.ok(told.includes('[DENIED BY USER]') && told.includes('Nothing was changed on Fake server'), 'A denied restart changes nothing');
    assert.ok(told.includes('started'), 'Log lines are read from the machine');
    const approvals = await evaluate('window.__serverApprovals');
    assert.deepEqual(approvals.map(a => a.type), ['server_change', 'server_change', 'server_change'], `Act mode still asks for every server change: ${JSON.stringify(approvals)}`);
    assert.ok(approvals[0].details.includes('on Fake server (deploy@fake-server.example.com)'), 'The approval names the machine');

    // The log watch: resuming it checks at once; a new matching line becomes an alert.
    const watches = await api('listLogWatches');
    assert.equal(watches.watches.length, 1, 'The watch was added');
    const watchId = watches.watches[0].id;
    appendFileSync(join(home, 'app.log'), 'kernel: Out of memory: killed process 42\n');
    await api('setLogWatchEnabled', watchId, false);
    await api('setLogWatchEnabled', watchId, true);
    await waitFor(async () => (await api('listLogWatches')).alerts.length === 1, 'The watch did not raise an alert', 30000);
    const alert = (await api('listLogWatches')).alerts[0];
    assert.deepEqual(alert.lines, ['kernel: Out of memory: killed process 42']);

    // The dialog lists it, and "Look into it" starts a Server chat on the machine with the alert in the message box.
    await evaluate(`document.querySelector('button[aria-label="Log watches"]').click(); true`);
    await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"][aria-label="Log watches"]')`), 'The Log watches dialog did not open');
    const serverChat = (await evaluate('window.agentApi.getState()')).sessionName;
    await evaluate(`[...document.querySelectorAll('[role="dialog"][aria-label="Log watches"] button')].find(b => b.textContent === 'Look into it').click(); true`);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName !== serverChat, 'Look into it did not start a chat');
    await waitFor(async () => (await composer()).value.includes('A log watch found 1 new log line'), 'The alert was not put in the message box');
    assert.equal((await evaluate('window.agentApi.getState()')).remote?.machine, 'Fake server', 'The new chat works on the alert\'s machine');

    await api('removeLogWatch', watchId);
    await api('deleteRemoteMachine', machine.id);
    step('server: a Server chat starts on a saved machine in its home folder, masks secrets, edits files with a backup, asks for every change even in Act mode, and a log watch alert opens a Server chat with the alert pre-filled');
  } finally {
    await evaluate('window.__stopServerApprovals?.(); true').catch(() => {});
    process.env.PATH = originalPath;
    await api('setMode', 'build').catch(() => {});
  }
}
