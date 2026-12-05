import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The `remote-chat` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function remoteChat(t) {
  const { S, activity, api, endpoint, evaluate, gitRun, openChat, openInPanel, refused, setLimits, step, toolResults, waitFor } = t;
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
    S.script = [
      { tool: 'read_file', args: { path: 'hello.txt' } },
      { tool: 'write_file', args: { path: 'notes/made-there.txt', content: 'written through ssh\n' } },
      { tool: 'run_shell', args: { command: 'pwd && cat notes/made-there.txt' } },
      { tool: 'text_search', args: { query: 'other machine' } },
      { tool: 'file_info', args: { path: 'hello.txt' } },
      'Done on the other machine.',
    ];
    await evaluate(`window.agentApi.sendMessage('work on the remote folder')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The remote turn did not end', 90000);
    const told = toolResults.join('\n');
    assert.ok(told.includes('hello from the other machine'), `read_file read the remote file: ${told.slice(0, 300)}`);
    assert.equal(readFileSync(join(remoteFolder, 'notes', 'made-there.txt'), 'utf8'), 'written through ssh\n', 'write_file wrote in the remote folder');
    assert.ok(told.includes(remoteFolder) && told.includes('Tier: ssh'), 'run_shell ran on the machine, in its folder');
    assert.ok(told.includes('hello.txt:1: hello from the other machine'), 'text_search searched the remote folder');
    assert.ok(/hello\.txt \| file \| \d+ bytes/.test(told), 'file_info reads the remote file');
    // The header of a Code chat holds only its title, VM status and context ring; the machine is named in the Files pane.
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Remote machine"]')`), false, 'The chat header does not repeat the machine');
    await openInPanel('Files');
    await waitFor(() => evaluate(`document.querySelector('#pane-explorer [aria-label="Remote machine"]')?.textContent === 'Fake box'`), 'The Files pane does not name the machine');
    // Close the panel again (what is open in it is kept for this chat only), so the chats after this one start without it.
    assert.ok(await evaluate(`(() => { const b = document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close side panel"]'); if (!b) return false; b.click(); return true; })()`), 'The open panel has a Close side panel button');
    await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Open side panel"]')`), 'The side panel did not close');
    // The chat keeps working there after another chat was opened in between.
    await openChat(S.codeChat);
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
    S.script = [{ tool: 'preview_start', args: { name: 'remote-web' } }, { tool: 'preview_logs', args: { name: 'remote-web' } }, 'Started it on the machine.'];
    await evaluate(`window.agentApi.sendMessage('start the dev server on the machine')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The remote preview turn did not end', 60000);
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
    S.script = [{ tool: 'write_file', args: { path: 'in-worktree.txt', content: 'made in the remote worktree\n' } }, 'Wrote it.'];
    await evaluate(`window.agentApi.sendMessage('write a file')`);
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, 'The worktree turn did not end', 60000);
    assert.equal(readFileSync(join(wtFolder, 'in-worktree.txt'), 'utf8'), 'made in the remote worktree\n', 'The file landed in the worktree on the machine');
    assert.equal(existsSync(join(remoteFolder, 'in-worktree.txt')), false, 'The main folder on the machine is untouched');
    assert.equal((await api('getSessionChanges')).files.some(file => file.path === 'in-worktree.txt'), true, 'Changes measures the worktree against its start commit');
    // The worktree survives a reopen, and the chat finds it again.
    await openChat(S.codeChat);
    await openChat(wtChat);
    assert.equal((await evaluate('window.agentApi.getState()')).remote.folder, wtFolder, 'The chat reopens in its worktree');
    assert.equal((await evaluate('window.agentApi.getState()')).worktree.enabled, true);
    // Removing it: refused while open, then the work is listed and removed only after exactly that is confirmed.
    assert.match(await refused('cleanupWorktree', wtChat), /Open another chat first/);
    await openChat(S.codeChat);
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
    S.script = [];
    S.reply = 'Done by this model.';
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
    await openChat(S.codeChat);
    await openChat(remoteChat);
    assert.equal((await evaluate('window.agentApi.getState()')).remote?.folder, remoteFolder, 'The chat keeps its own copy of the machine');
    await evaluate(`window.agentApi.setPermissionMode('ask')`);
    await openChat(S.codeChat);
    step('remote chat: a chat started on a saved machine reads, writes, searches and runs commands (and its tests) in the folder there through ssh, local-only tools say so, and it reopens on the machine');
  } finally {
    process.env.PATH = originalPath;
  }
}
