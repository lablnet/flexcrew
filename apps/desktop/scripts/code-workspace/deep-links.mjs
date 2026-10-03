import assert from 'node:assert/strict';
import { join } from 'node:path';

/**
 * The `deep-links` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function deepLinks(t) {
  const { S, dialogs, evaluate, openLink, project, step, waitFor } = t;
  // ---- Deep links ---------------------------------------------------------------------------
  const firstChat = (await evaluate('window.agentApi.getState()')).sessionName;

  S.nextAnswer = 1; // Cancel
  await openLink(`flexcrew://code/new?folder=${encodeURIComponent(project)}&q=${encodeURIComponent('Fix the login bug')}`);
  assert.equal(dialogs.length, 1, 'A folder link must ask before changing the workspace');
  assert.ok(dialogs[0].detail.includes(project), 'The confirmation must show the folder');
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.sessionName, firstChat, 'Declining the folder must change nothing');
  assert.notEqual(S.state.codeWorkspaceFolder, project);
  step('deep link: declined folder changes nothing');

  S.nextAnswer = 0; // Open folder
  await openLink(`flexcrew://code/new?folder=${encodeURIComponent(project)}&q=${encodeURIComponent('Fix the login bug')}`);
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).codeWorkspaceFolder === project, 'The confirmed folder did not become the workspace');
  S.state = await evaluate('window.agentApi.getState()');
  assert.notEqual(S.state.sessionName, firstChat, 'A new chat must open');
  assert.equal(S.state.messages.length, 0, 'A deep link must never send the prompt');
  await waitFor(() => evaluate(`document.querySelector('textarea:not([disabled])')?.value === 'Fix the login bug'`), 'The prompt was not pre-filled');
  assert.equal((await evaluate('window.agentApi.getState()')).messages.length, 0);
  step('deep link: confirmed folder opens a new Code chat with the prompt pre-filled, not sent');
  S.codeChat = S.state.sessionName;

  const before = dialogs.length;
  await openLink('flexcrew://code/new?send=1');
  await openLink('flexcrew://settings/delete-everything');
  await openLink(`flexcrew://code/new?folder=${encodeURIComponent(join(project, 'missing'))}`);
  await openLink('flexcrew://chat/code-does-not-exist');
  assert.equal(dialogs.length, before + 4, 'Each refused link must be explained');
  assert.ok(dialogs.slice(before).every(d => d.message === 'Link not opened'));
  assert.equal((await evaluate('window.agentApi.getState()')).sessionName, S.codeChat, 'Refused links must change nothing');
  step('deep link: unknown routes, extra parameters, missing folders and unknown chats are refused');
}
