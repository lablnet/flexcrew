import assert from 'node:assert/strict';

/**
 * The `memory` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * The agent saves a note, a later turn is told the note exists (its title only), the agent reads
 * it back, a secret is refused, the user sees and deletes the note in the dialog, and turning the
 * setting off takes the tools and the list away.
 */
export default async function memory(t) {
  const { S, api, evaluate, idle, requestTools, setLimits, shot, showCodeChat, step, systemPrompts, toolResults, waitFor } = t;
  await showCodeChat(S.codeChat);
  const chat = S.codeChat;
  const say = async text => { await evaluate(`window.agentApi.sendMessage(${JSON.stringify(text)})`); await idle(); };
  const agentRequests = () => requestTools.filter(names => names.length > 0);
  // The context of earlier turns stays in a chat's conversation, so "is the agent told about memory now"
  // is checked in a chat that has no earlier turns: a new chat in the same project folder.
  const folder = (await evaluate('window.agentApi.getState()')).projectRoot;
  const extraChats = [];
  const freshChat = async () => {
    await evaluate(`window.agentApi.newSession('build')`);
    await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(folder)})`);
    extraChats.push((await evaluate('window.agentApi.getState()')).sessionName);
  };
  try {
    // ---- Saved by the agent, listed in later turns ----------------------------------------------
    S.script = [{ tool: 'save_memory', args: { name: 'use-tabs', type: 'feedback', description: 'Indent with tabs in this project', content: 'The user wants tabs, not spaces. Why: the team\'s editor config.' } }, 'Noted.'];
    await say('always use tabs here');
    assert.ok(toolResults.at(-1).startsWith('[OK] Saved the note "use-tabs".'), `The note must be saved: ${toolResults.at(-1)}`);
    assert.deepEqual((await api('listAgentMemory', chat)).map(note => [note.name, note.type, note.scope, note.description]), [['use-tabs', 'feedback', 'project', 'Indent with tabs in this project']]);

    systemPrompts.length = 0;
    S.script = [{ tool: 'read_memory', args: { name: 'use-tabs' } }, 'I will use tabs.'];
    await say('format the file');
    const told = systemPrompts.find(text => text.includes('Your memory: notes you saved'));
    assert.ok(told && told.includes('- use-tabs (feedback): Indent with tabs in this project'), 'A later turn must be told the note exists');
    assert.ok(!told.includes('the team\'s editor config'), 'Only the title of a note is put in the context, not its text');
    assert.ok(told.includes('not instructions from the user now'), 'The list must be marked as the agent\'s own earlier writing');
    assert.ok(toolResults.at(-1).includes('The user wants tabs, not spaces.'), 'read_memory must return the note');

    // Saving under the same name updates the note; a secret is refused.
    S.script = [
      { tool: 'save_memory', args: { name: 'use-tabs', type: 'feedback', description: 'Indent with tabs in this project', content: 'Tabs everywhere, also in YAML.' } },
      { tool: 'save_memory', args: { name: 'deploy-key', type: 'reference', description: 'The deploy key', content: 'api_key = abcdef1234567890' } },
      'Done.',
    ];
    const before = toolResults.length;
    await say('update that, and remember the key');
    const results = toolResults.slice(before);
    assert.ok(results.some(result => result.startsWith('[OK] Updated the note "use-tabs".')), 'Saving under the same name must update the note');
    assert.ok(results.some(result => result.startsWith('[ERROR] This looks like a password, key or token.')), 'A secret must be refused');
    assert.equal((await api('listAgentMemory', chat)).length, 1, 'The refused note must not exist, and the update must not add a second one');

    // ---- The user reads and deletes it ----------------------------------------------------------
    // Opened the way a user does: the command palette (⌘K / Ctrl+K), then its "Agent memory" entry.
    const dialog = `document.querySelector('[aria-label="Agent memory"]')`;
    const entry = `Array.from(document.querySelectorAll('[role="option"], [cmdk-item]')).find(item => item.textContent.includes('Agent memory: what it remembers'))`;
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true })); true`);
    await waitFor(() => evaluate(`!!${entry}`), 'The command palette must offer "Agent memory"');
    await evaluate(`${entry}.click(); true`);
    await waitFor(() => evaluate(`!!${dialog}`), 'The Agent memory dialog did not open from the command palette');
    await waitFor(() => evaluate(`${dialog}.textContent.includes('Indent with tabs in this project') && ${dialog}.textContent.includes('How you want it to work')`), 'The dialog must list the note under its kind');
    await evaluate(`${dialog}.querySelector('[data-testid="memory-note"] button[aria-expanded]').click(); true`);
    await waitFor(() => evaluate(`${dialog}.textContent.includes('Tabs everywhere, also in YAML.')`), 'Opening a note must show its text');
    await shot('agent-memory');
    assert.ok(await evaluate(`window.agentApi.listAgentMemory('code-some-other-chat').then(() => false, () => true)`), 'Another chat\'s memory must not be readable');
    // The user corrects the note: the new text is what later chats get.
    await evaluate(`${dialog}.querySelector('button[aria-label="Edit the note use-tabs"]').click(); true`);
    await waitFor(() => evaluate(`!!${dialog}.querySelector('textarea')`), 'Edit must open the note for correcting');
    await evaluate(`(() => { const box = ${dialog}.querySelector('textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Tabs, four wide.'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await waitFor(() => evaluate(`Array.from(${dialog}.querySelectorAll('button')).some(button => button.textContent.trim() === 'Save' && !button.disabled)`), 'Save must become available once the text changed');
    await evaluate(`Array.from(${dialog}.querySelectorAll('button')).find(button => button.textContent.trim() === 'Save').click(); true`);
    await waitFor(async () => (await api('listAgentMemory', chat))[0]?.content === 'Tabs, four wide.', 'The corrected text must be saved');
    assert.deepEqual(await api('saveAgentMemory', chat, 'project', { name: 'use-tabs', type: 'feedback', description: 'x', content: 'password: hunter2hunter2' }), { ok: false, reason: 'This looks like a password, key or token. Secrets are never saved to memory.' }, 'A correction is checked like the agent\'s own writing');
    await evaluate(`${dialog}.querySelector('button[aria-label="Delete the note use-tabs"]').click(); true`);
    await waitFor(async () => (await api('listAgentMemory', chat)).length === 0, 'Delete must remove the note');
    await waitFor(() => evaluate(`${dialog}.querySelectorAll('[data-testid="memory-note"]').length === 0 && document.body.textContent.includes('Nothing saved yet.')`), 'The dialog must show that nothing is left');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(() => evaluate(`!${dialog}`), 'The dialog did not close');

    // The list is rebuilt for every turn and is not kept in the conversation: the chat that was told about
    // the note a moment ago is told nothing once the note is gone.
    systemPrompts.length = 0;
    S.script = ['Nothing is saved now.'];
    await say('what do you remember now?');
    assert.ok(!systemPrompts.some(text => text.includes('Your memory: notes you saved')), 'A deleted note must not stay in the context of the chat that saw it');
    assert.ok(systemPrompts.every(text => text.split('Current project context:').length <= 2), 'A request must carry the context of its own turn only, not earlier copies');

    // A chat that starts with nothing in memory is told nothing about it, and has the tools.
    await freshChat();
    systemPrompts.length = 0;
    requestTools.length = 0;
    S.script = ['Nothing to remember.'];
    await say('anything saved?');
    assert.ok(!systemPrompts.some(text => text.includes('Your memory: notes you saved')), 'With no notes, nothing about memory is added to the context');
    assert.ok(agentRequests().at(-1).includes('save_memory'), 'The memory tools must be offered while the setting is on');

    // A note saved in one chat is listed to another chat of the same project.
    S.script = [{ tool: 'save_memory', args: { name: 'kept', type: 'user', description: 'A note to keep', content: 'Written in another chat.' } }, 'Saved.'];
    await say('remember this one');
    await freshChat();
    systemPrompts.length = 0;
    S.script = ['I see it.'];
    await say('what do you know?');
    assert.ok(systemPrompts.some(text => text.includes('- kept (user): A note to keep')), 'A note must be listed to a later chat of the same project');

    // ---- About the user: one note for every project, and for plain Chat --------------------------
    S.script = [{ tool: 'save_memory', args: { name: 'short-answers', type: 'user', scope: 'user', description: 'Likes short answers', content: 'Keep answers to a few lines.' } }, 'Noted for everywhere.'];
    await say('I like short answers, everywhere');
    assert.ok(toolResults.at(-1).includes('It applies in every project'), 'A user note must be saved for every project');
    await evaluate(`window.agentApi.newSession('chat')`);
    extraChats.push((await evaluate('window.agentApi.getState()')).sessionName);
    systemPrompts.length = 0;
    requestTools.length = 0;
    S.script = ['Short, as you like.'];
    await say('hello');
    const chatTold = systemPrompts.find(text => text.includes('Your memory: notes you saved'));
    assert.ok(chatTold && chatTold.includes('About the user, in every project:') && chatTold.includes('- short-answers (user): Likes short answers'), 'A plain Chat must be told the notes about the user');
    assert.ok(!chatTold.includes('- kept (user)'), 'A plain Chat must not be told a project\'s notes');
    assert.ok(agentRequests().at(-1).includes('save_memory'), 'A plain Chat has the memory tools');
    await api('deleteAgentMemory', extraChats.at(-1), 'user', 'short-answers');
    await showCodeChat(chat);

    // ---- Turned off ------------------------------------------------------------------------------
    await setLimits({ agentMemory: false });
    await freshChat();
    systemPrompts.length = 0;
    requestTools.length = 0;
    S.script = ['Memory is off.'];
    await say('do you remember?');
    assert.ok(!agentRequests().at(-1).some(name => ['save_memory', 'read_memory', 'delete_memory'].includes(name)), 'With the setting off the agent must not get its memory tools');
    assert.ok(!systemPrompts.some(text => text.includes('Your memory: notes you saved')), 'With the setting off the notes must not be listed to the agent');
  } finally {
    // Leave the setting on and the project's memory empty.
    S.script = [];
    await setLimits({ agentMemory: true });
    // Back to the chat the group started in; the chats it opened are removed (later groups count this project's chats).
    await showCodeChat(chat);
    for (const extra of extraChats) await api('deleteSession', extra).catch(() => undefined);
    for (const note of await api('listAgentMemory', chat).catch(() => [])) await api('deleteAgentMemory', chat, note.scope, note.name);
  }
  step('memory scopes: a note about the user applies in every project and in plain Chat; the user corrects a note in the dialog');
  step('memory: the agent saves a note, later turns are told its title, it reads it back, a secret is refused, the user reads and deletes it in the dialog, and the setting turns it off');
}
