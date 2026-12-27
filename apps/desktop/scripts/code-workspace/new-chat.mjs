import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';

/**
 * The `new-chat` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function newChat(t) {
  const { S, api, evaluate, idle, project, step } = t;
  // A follow-up chat (suggested task, issue) stays in the folder; a plain new Code chat starts without one.
  const folderBefore = (await evaluate('window.agentApi.getState()')).codeWorkspaceFolder;
  assert.ok(folderBefore, 'This check needs a Code folder');
  assert.equal((await api('newSession', 'build', { keepWorkspace: true })).codeWorkspaceFolder, folderBefore, 'A follow-up chat must keep the folder');
  assert.notEqual((await api('newSession', 'build')).codeWorkspaceFolder, folderBefore, 'A plain new Code chat starts without the folder');
  step('new chat: a follow-up chat keeps the project folder, a plain new one does not');

  // The plain new chat has no folder: a folder named in its first message becomes its folder, with no dialog.
  S.script = ['Looking at it now.'];
  await evaluate(`window.agentApi.sendMessage(${JSON.stringify(`please review ${project} for me`)})`);
  await idle();
  const after = await evaluate('window.agentApi.getState()');
  assert.equal(realpathSync.native(after.codeWorkspaceFolder ?? ''), realpathSync.native(project), 'The folder named in the first message must become the chat folder');
  assert.equal(after.messages.filter(message => message.role === 'assistant').at(-1)?.content, 'Looking at it now.', 'The message must still be answered');
  step('new chat: the folder named in the first message becomes the chat folder');
}
