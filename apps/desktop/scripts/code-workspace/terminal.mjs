import assert from 'node:assert/strict';

/**
 * The `terminal` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function terminal(t) {
  const { S, api, evaluate, project, refused, shot, sleep, step, waitFor } = t;
  // ---- Run and Copy on command blocks ---------------------------------------------------------
  S.reply = 'Run the tests:\n\n```bash\necho flexcrew-run-ok && pwd\n```\n\nand this is two lines:\n\n```bash\ncd src\nls\n```\n\n```ts\nconst x = 1;\n```\n';
  S.state = await evaluate(`window.agentApi.sendMessage('how do I run it?').then(r => r.state ?? r)`);
  await waitFor(() => evaluate(`document.querySelectorAll('button[aria-label="Copy code"]').length === 3`), 'Every code block must offer Copy');
  assert.equal(await evaluate(`document.querySelectorAll('button[aria-label="Run command in terminal"]').length`), 1, 'Only the single-line shell block may offer Run');
  assert.equal(await evaluate(`!!document.querySelector('section[aria-label="Terminal"]')`), false, 'Nothing runs before the user clicks');
  assert.deepEqual((await evaluate('window.agentApi.terminalSnapshot()')).tabs, []);
  step('command blocks: Copy on all, Run only on the single-line shell block, nothing runs by itself');

  await evaluate(`document.querySelector('button[aria-label="Run command in terminal"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"]')`), 'Run did not open the terminal');
  // Code chats get a real terminal (a pty shown with xterm): the command is typed into its shell.
  const shellOutput = async () => { const snap = await evaluate('window.agentApi.terminalSnapshot()'); return snap.tabs[0] ? snap.output[snap.tabs[0].id] ?? '' : ''; };
  // The output as plain lines: Windows' console host moves the cursor and colours text with escape codes.
  // A line that is exactly the marker is output, never the echo of the typed command.
  const plainLines = async () => (await shellOutput())
    .replace(/\x1b\[[0-9;]*H/g, '\n')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07/g, '')
    .split(/\r?\n|\r/)
    .map(line => line.trim());
  await waitFor(async () => (await plainLines()).includes('flexcrew-run-ok'), 'The command output did not appear');
  await waitFor(async () => (await plainLines()).join('\n').includes(project), 'The command must run in the chat folder');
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

  // Typed input reaches the running command, Stop is Ctrl+C, and the shell survives it. The shell is
  // cmd.exe on Windows and a POSIX shell elsewhere; each marker is a value the shell works out
  // (`$((6*7))`, `%line%`), so the echo of the typed command never matches it.
  const run = command => evaluate(`window.agentApi.terminalRun(${JSON.stringify(command)})`);
  const windows = process.platform === 'win32';
  const tab = await run(windows ? 'set /p line=' : 'read line; echo "got:$line"; sleep 30');
  S.shellTab = tab;
  assert.equal(tab.id, firstTab.id, 'Run reuses the chat\'s shell');
  await sleep(300);
  await evaluate(`window.agentApi.terminalInput(${JSON.stringify(tab.id)}, 'typed\\r')`);
  if (windows) await run('echo got:%line%');
  await waitFor(async () => (await plainLines()).includes('got:typed'), 'Typed input did not reach the command');
  if (windows) { await run('ping -n 30 127.0.0.1'); await sleep(800); }
  await evaluate(`window.agentApi.terminalStop(${JSON.stringify(tab.id)})`);
  // The terminal gets an allowlisted environment, so cmd's marker is a variable set in the shell itself.
  if (windows) await run('set mark=42');
  await run(windows ? 'echo after-stop-%mark%' : 'echo after-stop-$((6*7))');
  await waitFor(async () => (await plainLines()).includes('after-stop-42'), 'Stop must interrupt the command and keep the shell', 12000);
  // A real terminal: the program sees a tty and the size the view reported. A console program on
  // Windows always has one, so there only the size is asked (`mode con` prints "Columns: N").
  let reported;
  if (windows) {
    await run('mode con');
    await waitFor(async () => (await plainLines()).some(line => /^Columns:\s+\d+$/.test(line)), 'The shell did not answer');
    reported = Number((await plainLines()).find(line => /^Columns:\s+\d+$/.test(line)).split(/\s+/)[1]);
  } else {
    await run('test -t 0 && echo tty-yes-$((6*7)); echo cols=$(tput cols)-$((6*7))');
    await waitFor(async () => /cols=\d+-42/.test(await shellOutput()), 'The shell did not answer');
    assert.ok((await shellOutput()).includes('tty-yes-42'), 'Programs must see a terminal');
    reported = Number(/cols=(\d+)-42/.exec(await shellOutput())[1]);
  }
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
}
