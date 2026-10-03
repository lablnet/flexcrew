import assert from 'node:assert/strict';

/**
 * The `side-chat` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function sideChat(t) {
  const { S, api, evaluate, idle, step, userPrompts, waitFor } = t;
  // ---- Side Chat with attached files: staged for the main chat, validated by the host, shown in the side transcript ----
  const state = await evaluate('window.agentApi.getState()');
  const chat = state.sessionName;
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const staged = await api('stageAttachmentBlobs', chat, [
    { name: 'note.txt', mimeType: 'text/plain', data: Buffer.from('side chat note SECRET-42').toString('base64') },
    { name: 'pic.png', mimeType: 'image/png', data: png },
  ]);
  assert.equal(staged.length, 2, 'Both files are staged for the main chat');
  // The panel offers the attach button and shows no chips yet.
  await evaluate(`document.querySelector('button[aria-label="Side Chat"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('#side-chat-panel button[aria-label="Attach files or images"]')`), 'The Side Chat panel has no attach button');
  step('side chat: the panel offers an attach button');
  await evaluate(`window.__sideEvents = []; window.__stopSide = window.agentApi.onSideChatUpdate(event => window.__sideEvents.push(event)); true`);
  const sideRequest = extra => ({ id: 'side-tab-1', sessionName: chat, projectRoot: state.projectRoot, text: '', ...extra });
  // Files that were never staged for this chat are refused and nothing is sent.
  userPrompts.length = 0;
  const stranger = { id: 'zz', kind: 'file', name: 'passwd', path: '/etc/passwd', mimeType: 'text/plain', size: 10 };
  const strangerError = await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ text: 'read it', attachments: [stranger] }))}).then(() => null, e => e.message)`);
  assert.ok(strangerError, 'An attachment the chat never staged is refused');
  assert.equal(userPrompts.length, 0, 'A refused side message never reaches the model');
  // Nothing typed and nothing attached is refused too.
  assert.ok(await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ text: '  ' }))}).then(() => null, e => e.message)`), 'An empty message is refused');
  // Staged files go out with the question (and alone, with no text).
  S.reply = 'I can see them.';
  await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ text: 'what is in these?', attachments: staged }))})`);
  const events = await evaluate('window.__sideEvents');
  const sentUser = events.find(event => event.type === 'message' && event.message.role === 'user');
  assert.equal(sentUser?.message.attachments?.length, 2, 'The side transcript shows both attachments on the question');
  // As in the main chat, an image goes to the model inside the message; other files are read by the agent from its store.
  assert.ok(userPrompts.at(-1).includes('image_url') && userPrompts.at(-1).includes('what is in these?'), 'The model was given the question and the image');
  assert.ok(events.some(event => event.type === 'message' && event.message.role === 'assistant' && String(event.message.content).includes('I can see them.')), 'The side reply arrives');
  step('side chat: the question and its attachments show in the side transcript and the image reaches the model; unstaged files and empty messages are refused');
  // It is a side branch: the main conversation did not get the message.
  const main = await evaluate('window.agentApi.getState()');
  assert.ok(!JSON.stringify(main.messages ?? []).includes('what is in these?'), 'The side question is not in the main history');
  // The side agent knows what "the main chat" is: asked to send something there, it leaves a note in that chat, no questions asked.
  S.reply = 'Done.';
  S.script = [{ tool: 'send_session_message', args: { session: 'main', message: 'Hi from the side chat' } }, 'Sent it to the main chat.'];
  await evaluate(`window.agentApi.sendSideChat(${JSON.stringify(sideRequest({ id: 'side-tab-2', text: 'Send Hi to main chat' }))})`);
  const noted = await evaluate('window.agentApi.getState()');
  assert.ok((noted.sessionNotes?.notes ?? []).some(note => note.text === 'Hi from the side chat' && note.fromTitle === 'Side chat'), `The main chat did not get the note: ${JSON.stringify(noted.sessionNotes)}`);
  assert.ok(userPrompts.some(prompt => prompt.includes('send_session_message') && prompt.includes('the main chat')), 'The first side turn tells the agent what the main chat is');
  assert.ok(!JSON.stringify(noted.messages ?? []).includes('Hi from the side chat'), 'The note is a banner, not a message in the main history');
  step('side chat: asked to send something to the main chat, the agent leaves a note there without asking which chat');
  await evaluate(`window.agentApi.discardSideChat('side-tab-2'); true`);
  // "Use in main chat": a reply from the side panel is put in the main box and never sent.
  await evaluate(`window.__stopSide?.(); window.agentApi.discardSideChat('side-tab-1'); true`);
  const mainBox = () => evaluate(`document.querySelector('textarea:not([disabled]):not([aria-label="Comment"]):not(#side-chat-panel textarea)')?.value ?? null`);
  S.reply = 'Idea from the side: use a queue.';
  await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'give me an idea'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').disabled`), 'The side chat Send button stayed disabled');
  await evaluate(`document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('#side-chat-panel button[aria-label="Use in main chat"]')`), 'The side reply has no Use in main chat button');
  // Without times: a restored message that was saved without one gets the time of each read.
  const mainHistory = async () => JSON.stringify(((await evaluate('window.agentApi.getState()')).messages ?? []).map(({ timestamp, ...message }) => message));
  const historyBefore = await mainHistory();
  await evaluate(`document.querySelector('#side-chat-panel button[aria-label="Use in main chat"]').click()`);
  await waitFor(async () => (await mainBox()) === 'Idea from the side: use a queue.', `The reply was not put in the main box: ${await mainBox()}`);
  assert.equal(await mainHistory(), historyBefore, 'Nothing was sent to the main chat');
  step('side chat: Use in main chat puts a reply in the main message box and sends nothing');
  // "Send to main chat" under a reply: the main chat gets it as a new message and starts on it.
  const mainHas = text => evaluate('window.agentApi.getState()').then(s => (s.messages ?? []).some(m => m.role === 'user' && String(m.content).includes(text)));
  const sendReplyButton = `[...document.querySelectorAll('#side-chat-panel button')].find(b => !b.closest('form') && b.textContent.trim() === 'Send to main chat')`;
  S.reply = 'Main chat took the idea.';
  await evaluate(`${sendReplyButton}.click()`);
  await waitFor(() => mainHas('Idea from the side: use a queue.'), 'Send to main chat did not send the reply to the main chat');
  await idle();
  assert.ok((await evaluate('window.agentApi.getState()')).messages.some(m => String(m.content).includes('Main chat took the idea.')), 'The main chat answered the handed-over message');
  assert.ok(await evaluate(`[...document.querySelectorAll('#side-chat-panel button')].some(b => b.textContent.trim() === 'Sent to main chat' && b.disabled)`), 'The button says it was sent');
  step('side chat: Send to main chat under a reply sends it to the main chat, which starts on it');
  // The draft in the side box can be handed over too, instead of asked on the side.
  S.reply = 'Main chat did the task.';
  await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'rename the helper please'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').disabled`), 'The side box offers no Send to main chat');
  await evaluate(`document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').click()`);
  await waitFor(() => mainHas('rename the helper please'), 'The side draft did not reach the main chat');
  await idle();
  assert.equal(await evaluate(`document.querySelector('#side-chat-panel textarea').value`), '', 'The side box is cleared once it was handed over');
  step('side chat: the draft in the side box can be sent to the main chat instead');
  // A command is not handed over: it would act on the main chat. The reason is shown and the draft stays.
  const countBeforeCommand = ((await evaluate('window.agentApi.getState()')).messages ?? []).length;
  await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, '/clear'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').disabled`), 'The side box offers no Send draft to main chat for the command check');
  await evaluate(`document.querySelector('#side-chat-panel form button[aria-label="Send draft to main chat"]').click()`);
  await waitFor(() => evaluate(`[...document.querySelectorAll('#side-chat-panel [role="alert"]')].some(a => a.textContent.includes('Commands run in the chat'))`), 'A command handed over was not refused with a reason');
  assert.equal(await evaluate(`document.querySelector('#side-chat-panel textarea').value`), '/clear', 'A refused draft stays in the box');
  const afterCommand = (await evaluate('window.agentApi.getState()')).messages ?? [];
  assert.ok(afterCommand.length >= countBeforeCommand && !afterCommand.some(m => m.role === 'user' && String(m.content).trim() === '/clear'), 'The command did not act on the main chat');
  await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, ''); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  step('side chat: a command is never handed to the main chat; the reason shows and the draft stays');
  // A task the side agent suggests shows a card whose button hands it to the main chat; nothing runs until it is clicked.
  S.script = [{ tool: 'suggest_task', args: { title: 'Add tests', prompt: 'Write tests for the queue helper' } }, 'I suggested it.'];
  await evaluate(`(() => { const box = document.querySelector('#side-chat-panel textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'what should main do next?'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await waitFor(() => evaluate(`!document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').disabled`), 'The side chat Send button stayed disabled for the task');
  await evaluate(`document.querySelector('#side-chat-panel button[aria-label="Send side chat message"]').click()`);
  const cardButton = `[...document.querySelectorAll('#side-chat-panel section[aria-label="Suggested task"] button')].find(b => b.textContent.trim() === 'Send to main chat')`;
  await waitFor(() => evaluate(`!!${cardButton}`), 'The suggested task card in Side Chat offers no Send to main chat');
  assert.equal(await mainHas('Write tests for the queue helper'), false, 'A suggested task runs nowhere until the user clicks');
  S.reply = 'Main chat wrote the tests.';
  await evaluate(`${cardButton}.click()`);
  await waitFor(() => mainHas('Write tests for the queue helper'), 'The suggested task did not reach the main chat');
  await idle();
  assert.ok(await evaluate(`document.querySelector('#side-chat-panel section[aria-label="Suggested task"]').textContent.includes('Sent to the main chat')`), 'The card says where the task went');
  step('side chat: a task the side agent suggests is handed to the main chat with one click');
  await evaluate(`document.querySelector('button[aria-label="Close side chat"]')?.click(); true`);
}
