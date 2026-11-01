import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import electron from 'electron';

/**
 * The `server` group of the Code workspace real-app test (`../test-code-workspace.mjs`): the server
 * tools in a Code chat (`docs/server-agent.md`).
 *
 * Always: a machine password in a message is replaced by ****** before any model sees it, the user
 * is told, and the log watch list answers.
 *
 * Against a real machine when `FLEXCREW_TEST_SSH` is set (`user@host:port`, with
 * `FLEXCREW_TEST_SSH_KEY` the private key file): the machine must run sshd, systemd and nginx, accept
 * the key, give the user passwordless sudo, and already be in this computer's known_hosts. The group
 * saves the machine from the chat, reads, edits a file with a backup, runs a config test, has a
 * restart denied, reloads nginx, adds a log watch and sees it fire. It changes the nginx welcome
 * page and puts it back at the end. Never point it at a machine other people use.
 */
export default async function server(t) {
  const { S, api, evaluate, idle, say, setComposer, shot, showCodeChat, sleep, step, textFit, toolResults, userPrompts, waitFor } = t;
  await showCodeChat(S.codeChat);

  // A password for a machine is taken out before the message goes anywhere; the rest is sent.
  S.script = [];
  S.reply = 'Noted.';
  const promptsBefore = userPrompts.length;
  await setComposer('ssh to 203.0.113.7 as root, the password is Hunter2! and check the disk');
  await evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"])').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); true`);
  await waitFor(() => evaluate(`document.body.textContent.includes('took a password or key out of this message')`), 'The window did not say the password was taken out');
  await idle();
  const sent = userPrompts.slice(promptsBefore).join('\n');
  assert.ok(sent.includes('the password is ****** and check the disk'), `The rest of the message was sent: ${sent.slice(0, 200)}`);
  assert.equal(sent.includes('Hunter2'), false, 'The model never got the password');
  assert.equal(JSON.stringify(await evaluate('window.agentApi.getState()')).includes('Hunter2'), false, 'The chat history does not keep the password');
  await waitFor(() => evaluate(`!document.querySelector('main').textContent.includes('Hunter2')`), 'The conversation still shows the password');
  await shot('server-password-removed');
  assert.deepEqual((await api('listLogWatches')).watches, [], 'The log watch list answers');
  step('server: a machine password in a message is replaced by ****** before the model or the history sees it, and the user is told');

  const target = process.env.FLEXCREW_TEST_SSH;
  const key = process.env.FLEXCREW_TEST_SSH_KEY;
  if (!target || !key) {
    step('server: no FLEXCREW_TEST_SSH machine given, so the tools were not run against a real one');
    return;
  }
  const match = /^([^@]+)@([^:]+):(\d+)$/.exec(target);
  assert.ok(match, 'FLEXCREW_TEST_SSH is user@host:port');
  const [, user, host, port] = match;
  /** Runs a command on the test machine directly, to check what the tools did. */
  const onMachine = command => execFileSync('ssh', ['-o', 'BatchMode=yes', '-i', key, '-p', port, `${user}@${host}`, command], { encoding: 'utf8' });
  const page = '/var/www/html/index.nginx-debian.html';
  const original = onMachine(`cat ${page}`);

  // Approvals: the save and the file change are left on screen for a picture, a restart is denied, the rest approved.
  await evaluate(`window.__server = { seen: [], held: [] }; window.__stopServer = window.agentApi.onApprovalNeeded(request => {
    window.__server.seen.push({ type: request.type, details: request.details });
    if (/^(Save the machine|Change the file)/.test(request.details)) { window.__server.held.push(request.id); return; }
    window.agentApi.approve(request.id, request.details.startsWith('Restart') ? 'deny' : 'once');
  }); true`);
  const approveHeld = async (picture) => {
    say(`server: waiting for the ${picture} approval`);
    await waitFor(async () => (await evaluate('window.__server.held.length')) > 0, `No approval waited for ${picture}`, 60000);
    await waitFor(() => evaluate(`!!document.querySelector('[data-prompt-surface="chat"] button')`), 'The approval card did not show');
    await shot(picture);
    await evaluate(`window.agentApi.approve(window.__server.held.shift(), 'once'); true`);
    say(`server: approved ${picture}; results so far: ${toolResults.length}`);
  };
  try {
    await evaluate(`window.agentApi.setPermissionMode('act')`);
    toolResults.length = 0;
    S.script = [
      { tool: 'remote_machines', args: { action: 'add', name: 'Test box', host, port: Number(port), user, key_file: key } },
      { tool: 'server_overview', args: { machine: 'Test box' } },
      { tool: 'server_read_file', args: { machine: 'Test box', path: '/etc/nginx/sites-enabled/default' } },
      { tool: 'server_write_file', args: { machine: 'Test box', path: page, sudo: true, edits: [{ find: '<title>Welcome to nginx!</title>', replace: '<title>Welcome to FlexCrew!</title>' }] } },
      { tool: 'server_run', args: { machine: 'Test box', command: 'nginx -t', sudo: true } },
      { tool: 'server_service', args: { machine: 'Test box', action: 'restart', service: 'nginx', sudo: true } },
      { tool: 'server_service', args: { machine: 'Test box', action: 'reload', service: 'nginx', sudo: true } },
      { tool: 'server_watch_logs', args: { machine: 'Test box', action: 'add', file: '/var/log/nginx/error.log', phrases: ['flexcrew-test-emerg'], every_minutes: 5, sudo: true } },
      'The test box is looked after.',
    ];
    // Not awaited: the send resolves only when the turn ends, and the turn waits on the cards answered below.
    await evaluate(`window.agentApi.sendMessage('look after my test box'); true`);
    await approveHeld('server-save-machine');
    await approveHeld('server-change-file');
    say('server: waiting for the turn to end');
    await waitFor(async () => !(await evaluate('window.agentApi.getState()')).processing && S.script.length === 0, `The server turn did not end (script left: ${S.script.length})`, 180000);
    await shot('server-chat');
    const card = `Array.from(document.querySelectorAll('.diff-block')).map(block => block.textContent).join('|')`;
    assert.match(await evaluate(card), /index\.nginx-debian\.html\s*on Test box/, 'The change card names the file and the machine');
    assert.equal(await evaluate(`!!document.querySelector('.diff-block [aria-label^="View /var/www"]')`), false, 'A file on a machine has no Open button');
    const told = toolResults.join('\n');
    assert.match(told, /Saved "Test box" .*reached it without a password prompt/, `The machine was saved and reached: ${told.slice(0, 400)}`);
    assert.match(told, /System: Ubuntu/, 'The overview read the machine');
    assert.match(told, /Init system: systemd/);
    assert.match(told, /server_name _;/, 'The nginx site config was read');
    assert.match(told, /Wrote \/var\/www\/html\/index\.nginx-debian\.html .*previous version is kept at .*\.flexcrew-backups/, 'The page was changed with a backup');
    assert.match(told, /syntax is ok|test is successful/, 'nginx -t ran through server_run');
    assert.match(told, /\[DENIED BY USER\].*Nothing was changed on Test box/, 'The denied restart changed nothing');
    assert.match(told, /Done: reload nginx on Test box/);
    assert.match(told, /Added watch-[0-9a-f]{8}/, 'The watch was added');
    const seen = await evaluate('window.__server.seen');
    assert.ok(seen.every(request => request.type === 'server_change'), `Every change asked as a server change: ${JSON.stringify(seen)}`);
    assert.equal(seen.length, 6, `Act mode still asked for every change: ${seen.map(request => request.details.split('\n')[0]).join(' | ')}`);

    assert.match(onMachine(`cat ${page}`), /<title>Welcome to FlexCrew!<\/title>/, 'The page on the machine changed');
    assert.match(onMachine(`ls ~/.flexcrew-backups`), /var%www%html%index\.nginx-debian\.html\./, 'The backup is in the home folder');
    assert.match(onMachine('curl -s http://127.0.0.1/'), /Welcome to FlexCrew!/, 'nginx serves the changed page after the reload');

    // The watch fires on a new matching line (resuming it checks at once).
    const watch = (await api('listLogWatches')).watches[0];
    onMachine(`echo "$(date) [emerg] flexcrew-test-emerg from the real-app check" | sudo -n tee -a /var/log/nginx/error.log >/dev/null`);
    await api('setLogWatchEnabled', watch.id, false);
    await api('setLogWatchEnabled', watch.id, true);
    await waitFor(async () => (await api('listLogWatches')).alerts.length > 0, 'The log watch did not raise an alert', 60000);
    const [alert] = (await api('listLogWatches')).alerts;
    assert.match(alert.lines[0], /flexcrew-test-emerg/);
    // The dialog, opened the way a user does: the command palette, "Log watches and alerts…".
    const dialog = `document.querySelector('[aria-label="Log watches"]')`;
    const entry = `Array.from(document.querySelectorAll('[role="option"], [cmdk-item]')).find(item => item.textContent.includes('Log watches and alerts'))`;
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true })); true`);
    await waitFor(() => evaluate(`!!${entry}`), 'The command palette must offer the log watches');
    await evaluate(`${entry}.click(); true`);
    await waitFor(() => evaluate(`!!${dialog} && ${dialog}.textContent.includes('flexcrew-test-emerg')`), 'The Log watches dialog did not show the alert');
    await shot('server-log-watches');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);

    // Settings → Remote machines shows the machine, its watch and the alert, and its text fits at a wide and a narrow window.
    await evaluate(`document.querySelector('button[aria-label="Settings"]').click(); true`);
    await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not open');
    await evaluate(`Array.from(document.querySelectorAll('nav[aria-label="Settings sections"] button')).find(b => b.textContent.trim() === 'Remote machines').click(); true`);
    await waitFor(() => evaluate(`!!document.querySelector('ul[aria-label="Saved remote machines"]') && document.body.textContent.includes('flexcrew-test-emerg')`), 'Settings → Remote machines did not list the machine and the alert');
    const size = S.win.getSize();
    try {
      for (const [width, height] of [[1280, 820], [900, 600]]) {
        S.win.setSize(width, height);
        await sleep(300);
        assert.deepEqual(await textFit(), [], `Text fits on Settings → Remote machines at ${width}x${height}`);
        await shot(`server-settings-${width}`);
      }
      // The light theme too (the test home's theme follows the system).
      electron.nativeTheme.themeSource = 'light';
      await waitFor(() => evaluate(`document.documentElement.classList.contains('light')`), 'The light theme did not apply');
      await sleep(300);
      await shot('server-settings-light');
      electron.nativeTheme.themeSource = 'system';
      await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Add machine').click(); true`);
      await waitFor(() => evaluate(`!!document.querySelector('input[aria-label="Private key file"]')`), 'The add machine form did not open');
      assert.deepEqual(await textFit(), [], 'Text fits in the add machine form at 900x600');
      await shot('server-settings-add');
      await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Cancel').click(); true`);
    } finally {
      S.win.setSize(...size);
      electron.nativeTheme.themeSource = 'system';
      await evaluate(`document.querySelector('nav[aria-label="Settings sections"] button[aria-label="Back to app"]')?.click(); true`);
    }
    await api('removeLogWatch', watch.id);
    step('server: in a Code chat the agent saved a real machine from the chat, read it, changed a file with a backup, ran nginx -t, had a restart denied, reloaded nginx and set up a log watch that fired, and Act mode asked for every change');
  } finally {
    await evaluate('window.__stopServer?.(); true').catch(() => {});
    await evaluate(`window.agentApi.setPermissionMode('ask')`).catch(() => {});
    try { execFileSync('ssh', ['-o', 'BatchMode=yes', '-i', key, '-p', port, `${user}@${host}`, `sudo -n tee ${page} >/dev/null`], { input: original }); } catch { /* the check above already failed */ }
    const machines = await api('listRemoteMachines').catch(() => []);
    for (const machine of machines.filter(entry => entry.name === 'Test box')) await api('deleteRemoteMachine', machine.id).catch(() => {});
  }
}
