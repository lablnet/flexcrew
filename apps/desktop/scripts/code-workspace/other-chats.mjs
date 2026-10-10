import assert from 'node:assert/strict';

/**
 * The `other-chats` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function otherChats(t) {
  const { S, activity, evaluate, idle, openChat, shot, sleep, step, toolResults, waitFor } = t;
  // ---- Other chats: list, read, leave a note; suggested tasks -----------------------------------
  // The open chat (A) writes to the Code chat that was made for the worktree check.
  const noteSender = S.chatA;
  const noteTarget = S.worktreeChat;
  await openChat(noteSender);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === noteSender, 'Chat A did not open');
  await idle();
  toolResults.length = 0;
  S.script = [
    { tool: 'list_sessions', args: {} },
    { tool: 'read_session', args: { session: noteTarget } },
    { tool: 'send_session_message', args: { session: noteTarget, message: 'The build is green again.' } },
    { tool: 'suggest_task', args: { title: 'Update the docs', prompt: 'Update the README to describe the new heading.' } },
    'Told the other chat and suggested a follow-up.',
  ];
  const noteTurn = await evaluate(`window.agentApi.sendMessage('tell my other chat the build is green').then(r => ({ started: r.started }), e => ({ error: e.message }))`);
  assert.deepEqual(noteTurn, { started: true }, `The turn did not start: ${JSON.stringify([noteTurn, await activity()])}`);
  await idle();
  assert.ok(toolResults.some(r => r.includes(noteTarget) && r.includes('other chat')), 'list_sessions must list the other Code chat');
  assert.ok(!toolResults.some(r => /\bchat-\d+ \|/.test(r)), 'A Code chat must not see Chat-mode chats');
  assert.ok(toolResults.some(r => r.includes('[OK] The message was left')), 'The note must be delivered');
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Suggested task"]')`), 'The suggested task card did not appear');
  await shot('suggested-task');
  assert.equal((await evaluate('window.agentApi.getState()')).sessionNotes.notes.length, 0, 'The sender must not get its own note');
  await openChat(noteTarget);
  await waitFor(() => evaluate(`document.querySelector('aside[aria-label="Message from another chat"]')?.innerText.includes('The build is green again.') ?? false`), 'The note did not appear in the other chat');
  await shot('session-note');
  const beforeNote = (await evaluate('window.agentApi.getState()')).messages.length;
  await sleep(300);
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, beforeNote, 'A note must not become a message by itself');
  await evaluate(`[...document.querySelectorAll('aside[aria-label="Message from another chat"] button')].find(b => b.textContent === 'Dismiss').click()`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionNotes.notes.length === 0, 'Dismiss did not remove the note');
  // The banner itself must go, not only the host's copy of the note.
  await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Message from another chat"]')`), 'The note stayed on screen after Dismiss');
  await openChat(noteSender);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).sessionName === noteSender, 'Could not return to the sending chat');
  step('other chats: an agent lists and reads Code chats, leaves a note the other chat shows (never sends), and suggests a task as a card');
}
