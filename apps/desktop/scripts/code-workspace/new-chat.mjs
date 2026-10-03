import assert from 'node:assert/strict';

/**
 * The `new-chat` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function newChat(t) {
  const { api, evaluate, step } = t;
  // A follow-up chat (suggested task, issue) stays in the folder; a plain new Code chat starts without one.
  const folderBefore = (await evaluate('window.agentApi.getState()')).codeWorkspaceFolder;
  assert.ok(folderBefore, 'This check needs a Code folder');
  assert.equal((await api('newSession', 'build', { keepWorkspace: true })).codeWorkspaceFolder, folderBefore, 'A follow-up chat must keep the folder');
  assert.notEqual((await api('newSession', 'build')).codeWorkspaceFolder, folderBefore, 'A plain new Code chat starts without the folder');
  step('new chat: a follow-up chat keeps the project folder, a plain new one does not');
}
