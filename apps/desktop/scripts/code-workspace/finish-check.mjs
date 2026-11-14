import assert from 'node:assert/strict';

/**
 * The `finish-check` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * With "Check the work before finishing" on, a Code turn that changes a file and runs nothing
 * afterwards is followed by one automatic message asking the agent to check its change. The turn
 * that message starts is never checked again, and a turn that verified its change gets none.
 */
export default async function finishCheck(t) {
  const { S, evaluate, idle, setLimits, showCodeChat, sleep, step, userPrompts, waitFor } = t;
  await showCodeChat(S.codeChat);
  const state = () => evaluate('window.agentApi.getState()');
  // An earlier group (spending) leaves an unfinished item on this chat's task list, and an unfinished item is itself
  // a reason for a check; finish it first (the harness keeps finish checks off until this group turns them on).
  const leftOpen = (await state()).todos ?? [];
  if (leftOpen.length) {
    S.script = [{ tool: 'update_todos', args: { todos: leftOpen.map(todo => ({ content: todo.content, status: 'completed' })) } }, 'Tidied the list.'];
    await evaluate(`window.agentApi.sendMessage('close the open items')`);
    await idle();
  }
  const modeBefore = (await state()).permissionMode ?? 'ask';
  // Saving settings puts the chat back on the mode from Settings, so Act mode is chosen after it.
  const act = () => evaluate(`window.agentApi.setPermissionMode('act')`);
  await setLimits({ finishCheck: true, promptSuggestions: false });
  await act();
  // Each model request of a turn repeats the message that started it, so requests are grouped by turn:
  // a finish check is counted once per turn it started.
  const checks = from => userPrompts.slice(from).filter((prompt, index, all) => prompt.startsWith('[Finish check]') && all[index - 1] !== prompt);
  const lastReply = async () => JSON.stringify((await state()).messages.at(-1));
  try {
    // ---- An unchecked edit is followed by exactly one check -------------------------------------
    let from = userPrompts.length;
    S.script = [
      { tool: 'write_file', args: { path: 'finish-check.txt', content: 'first' } },
      'I wrote the file.',
      // The check's own turn: the agent verifies, edits once more and stops. That turn is not checked again.
      { tool: 'write_file', args: { path: 'finish-check.txt', content: 'second' } },
      'Checked: the file is in place.',
    ];
    await evaluate(`window.agentApi.sendMessage('write the file')`);
    await waitFor(async () => (await lastReply()).includes('Checked: the file is in place.'), 'An unchecked edit must be followed by a finish check that the agent answers', 20000);
    await idle();
    await sleep(900);
    assert.equal(checks(from).length, 1, 'Exactly one finish check must follow one message of the user');
    assert.ok(checks(from)[0].includes('You changed files and ran nothing afterwards to check the change.'), 'The check must say what was left open');
    const now = await state();
    assert.equal(now.processing, false, 'Nothing further must start');
    // Earlier groups may have left items on this chat's task list; then the same check also names those.
    const notice = now.messages.find(message => message.content.startsWith('Finish check: asked the agent to') && message.content.endsWith('check its change'));
    assert.ok(notice && notice.role === 'system', 'The check must show as a one-line notice, not as something the user wrote');
    assert.ok(!now.messages.some(message => message.role === 'user' && message.content.startsWith('[Finish check]')), 'The raw message must not be shown as a user message');

    // ---- A change that was checked gets none ----------------------------------------------------
    from = userPrompts.length;
    S.script = [{ tool: 'write_file', args: { path: 'finish-check.txt', content: 'third' } }, { tool: 'run_shell', args: { command: 'cat finish-check.txt' } }, 'Wrote it and read it back.'];
    await evaluate(`window.agentApi.sendMessage('change it and check it')`);
    await idle();
    await sleep(900);
    assert.equal(checks(from).length, 0, 'A turn that ran something after its edit must not be checked');
    assert.equal((await state()).processing, false);

    // ---- Turned off: nothing is sent ------------------------------------------------------------
    await setLimits({ finishCheck: false });
    await act();
    from = userPrompts.length;
    S.script = [{ tool: 'write_file', args: { path: 'finish-check.txt', content: 'fourth' } }, 'Wrote it.'];
    await evaluate(`window.agentApi.sendMessage('change it again')`);
    await idle();
    await sleep(900);
    assert.equal(checks(from).length, 0, 'With the setting off no check must be sent');
  } finally {
    // Leave the settings and the mode as the harness set them for the other groups.
    S.script = [];
    await setLimits({ finishCheck: false, promptSuggestions: true });
    await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
  }
  step('finish check: an edit nothing verified is followed by exactly one automatic check shown as a notice; a verified change and a chat with the setting off get none');
}
