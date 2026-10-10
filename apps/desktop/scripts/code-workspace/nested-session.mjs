import assert from 'node:assert/strict';

/**
 * The `nested-session` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function nestedSession(t) {
  const { requestHistories, S, activity, api, evaluate, idle, modeOf, openChat, showCodeChat, shot, step, toolResults, waitFor } = t;
  // ---- start_session: the agent starts a task in a chat of its own, listed under the chat that started it ----
  const state = () => evaluate('window.agentApi.getState()');
  const chatNames = async () => (await evaluate('window.agentApi.listSessions()')).map(chat => chat.name);
  await showCodeChat(S.codeChat);
  await idle();
  const parent = (await state()).sessionName;
  const modeBefore = await modeOf();
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  // Stands in for the user's click on Allow once, and records what was asked.
  await evaluate(`window.__nestedApprovals = []; window.__stopNestedApprovals = window.agentApi.onApprovalNeeded(request => { window.__nestedApprovals.push({ type: request.type, details: request.details }); window.agentApi.approve(request.id, 'once'); }); true`);
  const before = await chatNames();
  toolResults.length = 0;
  // The starting chat and the nested chat both ask the model after the tool call, in either order: the same reply serves both.
  S.script = [
    { tool: 'start_session', args: { title: 'Nested check', prompt: 'Summarise the README for the nested check.' } },
    'Reply after the nested start.',
    'Reply after the nested start.',
  ];
  const turn = await evaluate(`window.agentApi.sendMessage('do that in its own chat').then(r => ({ started: r.started }), e => ({ error: e.message }))`);
  assert.deepEqual(turn, { started: true }, `The turn did not start: ${JSON.stringify(turn)}`);
  await idle();
  const asked = await evaluate('window.__nestedApprovals');
  assert.equal(asked.filter(item => item.type === 'start_session').length, 1, `The user is asked once before a nested chat starts: ${JSON.stringify(asked)}`);
  assert.match(asked.find(item => item.type === 'start_session').details, /Nested check[\s\S]*Summarise the README/, 'The approval shows the title and the task');
  assert.ok(toolResults.some(r => r.includes('[OK] Started "Nested check" in a nested chat')), `The tool must say it started: ${JSON.stringify(toolResults.slice(-2))}`);
  assert.equal((await state()).sessionName, parent, 'The starting chat is the open chat again');
  // The starting chat may be saved only now (with its first message), so it is not counted as new.
  const created = (await chatNames()).filter(name => !before.includes(name) && name !== parent);
  assert.equal(created.length, 1, `One chat was made: ${JSON.stringify(created)}`);
  const [child] = created;
  const place = (await api('listChatPlaces'))[child];
  assert.equal(place?.parent, parent, 'The nested chat is linked under the chat that started it');
  assert.equal(place?.nested, true, 'It is marked as a nested chat, not a fork');
  await waitFor(async () => (await evaluate('window.agentApi.listSessions()')).find(chat => chat.name === child)?.title === 'Nested check', 'The nested chat did not get the task\'s title');
  await waitFor(() => evaluate(`!!document.querySelector('[data-nested-session=${JSON.stringify(child)}]')`), 'The nested chat card did not appear in the conversation');
  // Its first turn ends in the background: the last reply is left here as a note, never as a message.
  await waitFor(async () => !(await activity()).running.includes(child), 'The nested chat did not finish', 30000);
  await waitFor(async () => (await state()).sessionNotes.notes.some(note => note.fromSession === child && note.text.includes('Reply after the nested start.')), 'The nested chat\'s reply was not left as a note');
  assert.ok(!(await state()).messages.some(m => m.role === 'user' && String(m.content).includes('Reply after the nested start.')), 'The note must not become a message by itself');
  await shot('nested-session-card');
  // Dismiss takes the note off the screen.
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Message from another chat"]')`), 'The note banner did not appear');
  await evaluate(`[...document.querySelectorAll('aside[aria-label="Message from another chat"] button')].find(b => b.textContent === 'Dismiss').click()`);
  await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Message from another chat"]')`), 'The note stayed on screen after Dismiss');
  step('nested-session: start_session asks, starts the task in a chat under this one, shows a card and leaves the reply as a note');

  // The card opens the chat; the task went in as its first message.
  await evaluate(`document.querySelector('[data-nested-session=${JSON.stringify(child)}]').click()`);
  await waitFor(async () => (await state()).sessionName === child, 'The card did not open the nested chat');
  await waitFor(async () => (await state()).messages.some(m => m.role === 'user' && m.content === 'Summarise the README for the nested check.'), 'The task is not the nested chat\'s first message');
  await idle();

  // One level deep: a nested chat cannot start nested chats, and the user is not asked about it.
  const beforeSecond = await chatNames();
  await evaluate('window.__nestedApprovals.length = 0');
  toolResults.length = 0;
  S.script = [{ tool: 'start_session', args: { title: 'Deeper', prompt: 'Go one level deeper.' } }, 'Could not.'];
  await evaluate(`window.agentApi.sendMessage('start another one')`);
  await idle();
  assert.ok(toolResults.some(r => r.includes('[NOT STARTED]') && r.includes('cannot start nested chats')), `A nested chat must be refused: ${JSON.stringify(toolResults.slice(-2))}`);
  assert.equal((await evaluate('window.__nestedApprovals')).length, 0, 'Nothing is asked for a start that cannot happen');
  assert.deepEqual((await chatNames()).sort(), [...beforeSecond].sort(), 'No chat was made');
  step('nested-session: the card opens the chat, and a nested chat cannot start chats of its own');

  // Back in the starting chat; the nested chat would show under it in the chat list, which later groups count.
  await showCodeChat(parent);
  await waitFor(async () => (await state()).sessionName === parent, 'Could not return to the starting chat');
  await api('deleteSession', child);
  assert.equal((await api('listChatPlaces'))[child], undefined, 'A deleted nested chat leaves no link behind');

  // ---- A suggested task: "Start in a new chat" starts it as a nested chat with one click ----
  const beforeCard = await chatNames();
  await evaluate('window.__nestedApprovals.length = 0');
  S.script = [{ tool: 'suggest_task', args: { title: 'Card task', prompt: 'Do the card task.' } }, 'Suggested it.'];
  await evaluate(`window.agentApi.sendMessage('anything else worth doing?')`);
  await idle();
  const cardButton = `[...document.querySelectorAll('section[aria-label="Suggested task"]')].at(-1)`;
  await waitFor(() => evaluate(`!!${cardButton}`), 'The suggested task card did not appear');
  assert.deepEqual((await chatNames()).sort(), [...beforeCard].sort(), 'A suggestion starts nothing by itself');
  S.script = ['Card task reply.'];
  await evaluate(`[...${cardButton}.querySelectorAll('button')].find(b => b.textContent.trim() === 'Start in a new chat').click()`);
  let cardChat;
  await waitFor(async () => { [cardChat] = (await chatNames()).filter(name => !beforeCard.includes(name)); return !!cardChat; }, 'The click did not start a chat');
  await waitFor(() => evaluate(`!!${cardButton}.querySelector('[data-nested-session=${JSON.stringify('CHAT')}]')`.replace('CHAT', cardChat)), 'The card does not show the chat it started');
  await waitFor(async () => (await state()).sessionName === parent, 'The user must stay in the chat they clicked in');
  const cardPlace = (await api('listChatPlaces'))[cardChat];
  assert.deepEqual([cardPlace?.parent, cardPlace?.nested], [parent, true], 'The chat is nested under the chat the card is in');
  assert.equal((await evaluate('window.__nestedApprovals')).length, 0, 'The click is the decision: nothing more is asked');
  await waitFor(async () => (await state()).sessionNotes.notes.some(note => note.fromSession === cardChat && note.text.includes('Card task reply.')), 'The task did not run in the nested chat', 30000);
  await waitFor(async () => !(await activity()).running.includes(cardChat), 'The nested chat did not finish');
  await shot('nested-session-from-card');
  step('nested-session: "Start in a new chat" on a suggested task starts it as a nested chat with one click, and the user stays where they are');

  // ---- A nested chat that inherits the conversation --------------------------------------------
  // Asked for by the agent: the new chat starts with a copy of what was said here, and the user is told so.
  await evaluate('window.__nestedApprovals.length = 0; true');
  S.script = ['The secret word is PERIWINKLE.'];
  await evaluate(`window.agentApi.sendMessage('remember the secret word')`);
  await idle();
  const namesBefore = await chatNames();
  const requestsBefore = requestHistories.length;
  S.script = [
    { tool: 'start_session', args: { title: 'Uses the conversation', prompt: 'Use what we discussed.', context: 'conversation' } },
    'Reply with the conversation in hand.',
    'Reply with the conversation in hand.',
  ];
  await evaluate(`window.agentApi.sendMessage('do it in its own chat, with what we discussed')`);
  await idle();
  const inheritAsked = (await evaluate('window.__nestedApprovals')).find(item => item.type === 'start_session');
  assert.ok(inheritAsked && inheritAsked.details.includes('It starts with a copy of this conversation'), 'The user must be told the new chat gets a copy of the conversation');
  const [inherited] = (await chatNames()).filter(name => !namesBefore.includes(name));
  assert.ok(inherited, 'The nested chat was made');
  await waitFor(async () => !(await activity()).running.includes(inherited), 'The inheriting nested chat did not finish', 30000);
  // Its first request carried the earlier conversation, then the task.
  const inheritedRequest = requestHistories.slice(requestsBefore).find(history => history.at(-1) === 'Use what we discussed.');
  assert.ok(inheritedRequest, 'The nested chat must be given its task as the last message');
  assert.ok(inheritedRequest.includes('remember the secret word') && inheritedRequest.includes('The secret word is PERIWINKLE.'), `The nested chat must start with the conversation it came from: ${JSON.stringify(inheritedRequest.slice(-6))}`);
  // The earlier nested chat, started without it, knew only its prompt.
  await openChat(inherited);
  assert.ok((await state()).messages.some(message => message.content === 'The secret word is PERIWINKLE.'), 'The copy is part of the nested chat\'s own history');
  await openChat(parent);
  await api('deleteSession', inherited);
  step('nested-session: with context "conversation" the nested chat starts with a copy of the conversation, and the user is told before it starts');

  // Leave things as they were for the groups that follow.
  await api('deleteSession', cardChat);
  await evaluate('window.__stopNestedApprovals(); delete window.__stopNestedApprovals; delete window.__nestedApprovals; true');
  for (const note of (await state()).sessionNotes.notes) await evaluate(`window.agentApi.dismissSessionNote(${JSON.stringify(note.id)})`);
  await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
}
