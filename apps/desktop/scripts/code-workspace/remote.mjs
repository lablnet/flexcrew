import assert from 'node:assert/strict';

/**
 * The `remote` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function remote(t) {
  const { api, evaluate, refused, step, waitFor } = t;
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
}
