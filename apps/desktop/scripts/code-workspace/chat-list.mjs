import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync } from 'node:fs';
import { basename, join } from 'node:path';

/**
 * The `chat-list` group of the Code workspace real-app test (`../test-code-workspace.mjs`): the
 * project on top of the chat list, with that project's chats under it.
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function chatList(t) {
  const { S, api, evaluate, home, idle, openChat, project, shot, showCodeChat, step, waitFor } = t;
  const state = () => evaluate('window.agentApi.getState()');
  const header = () => evaluate(`document.querySelector('[data-chat-list-header] [data-project-name]')?.textContent ?? null`);
  /** Titles of the chats listed (not the archive, not a search). */
  const rowCount = () => evaluate(`document.querySelector('[data-chat-list-header]').closest('aside').querySelectorAll('li button[title*="Double-click to rename"]').length`);
  const openSwitcher = () => evaluate(`document.querySelector('[data-chat-list-header] button[aria-haspopup="menu"][aria-label^="Project"]').click(); true`);
  const pick = label => evaluate(`(() => { const item = [...document.querySelectorAll('[role="menu"][aria-label="Projects"] button')].find(b => b.textContent.trim().startsWith(${JSON.stringify(label)})); item?.click(); return !!item; })()`);
  const allFlag = 'flexcrew.chatList.allProjects.v1.code';

  await showCodeChat(S.codeChat);
  await evaluate(`localStorage.removeItem(${JSON.stringify(allFlag)}); true`);
  // The chat has not worked anywhere yet as far as the host knows: it opens in whatever folder was last used.
  await api('setCodeWorkspace', project);
  // By default every folder is listed, each with its chats under it.
  const sections = () => evaluate(`[...document.querySelector('[data-chat-list-header]').closest('aside').querySelectorAll('section[aria-label] > h3')].map(h => h.textContent.trim())`);
  await waitFor(async () => (await header()) === 'All folders', 'The list does not start with every folder');
  S.reply = 'Reply in the first project.';
  S.script = [];
  await evaluate(`window.agentApi.sendMessage('a turn in the first project')`);
  await idle();
  await waitFor(async () => (await api('listChatPlaces'))[S.codeChat]?.folder === project, 'The host did not remember the chat\'s project');

  // A chat in a second folder is another project: the header follows the open chat, and the list is narrowed to it.
  const second = realpathSync(mkdtempSync(join(home, 'second-')));
  await evaluate(`window.agentApi.newSession('build')`);
  await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(second)})`);
  const secondChat = (await state()).sessionName;
  S.reply = 'Reply in the second project.';
  await evaluate(`window.agentApi.sendMessage('a turn in the second project')`);
  await idle();
  await waitFor(async () => { const seen = await sections(); return seen.includes(basename(project)) && seen.includes(basename(second)); }, 'Both folders must be listed, each as a section');
  assert.equal(await evaluate(`document.querySelector('section[aria-label=${JSON.stringify(basename(second))}]').querySelectorAll('li').length`), 1, 'The second folder lists its one chat');
  await shot('chat-list-code');
  step('chat list: every folder is listed with its chats under it');

  // The switcher lists both projects; "All chats" lists everything.
  await openSwitcher();
  await waitFor(() => evaluate(`!!document.querySelector('[role="menu"][aria-label="Projects"]')`), 'The project switcher did not open');
  const offered = await evaluate(`[...document.querySelectorAll('[role="menu"][aria-label="Projects"] button')].map(b => b.textContent.trim())`);
  assert.ok(offered.some(text => text.startsWith(basename(project))) && offered.some(text => text.startsWith(basename(second))), `The switcher lists both projects: ${offered.join(' | ')}`);
  await shot('chat-list-switcher');
  // Choosing a folder narrows the list to it and opens its newest chat, in its own folder again.
  assert.equal(await pick(basename(project)), true, 'The first project can be chosen');
  await waitFor(async () => (await state()).codeWorkspaceFolder === project && (await header()) === basename(project), 'Choosing a project did not open it');
  assert.deepEqual(await sections(), [], 'A single folder is one plain list');
  const opened = (await state()).sessionName;
  assert.equal((await api('listChatPlaces'))[opened]?.folder, project, 'The chat that opened belongs to the chosen project');
  assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(allFlag)})`), 'false', 'Choosing a project narrows the list again');
  await shot('chat-list-code-one-folder');
  step('chat list: the switcher lists the projects, All chats, and opens a project in its folder');

  // "+" starts a chat in the project the header names.
  await evaluate(`document.querySelector('[data-chat-list-header] button[aria-label="New chat"]').click(); true`);
  await waitFor(async () => (await state()).sessionName !== opened, 'The + button did not start a chat');
  const fresh = await state();
  assert.equal(fresh.codeWorkspaceFolder, project, 'A new chat stays in the project');
  assert.equal(await header(), basename(project));
  // The order menu offers date groups.
  await evaluate(`document.querySelector('[data-chat-list-header] button[aria-label="Sort and filter chats"]').click(); true`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role="menu"][aria-label="Sort and filter chats"] button')].map(b => b.textContent.trim())`), ['Newest first', 'Group by date', 'Name (A to Z)', 'Show archived chats']);
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.body.click(); true`);

  // A chat in its own worktree is marked with a branch icon, under its repository.
  await openChat(S.worktreeChat);
  await idle();
  await waitFor(async () => (await header()) === basename(S.repoProject), 'A worktree chat is listed under its repository');
  // Back to every folder, the default.
  await openSwitcher();
  assert.equal(await pick('All folders'), true, 'The switcher offers All folders');
  await waitFor(async () => (await header()) === 'All folders' && (await rowCount()) > 1, 'All folders did not list every folder\'s chats');
  await waitFor(() => evaluate(`!!document.querySelector('[data-chat-list-header]').closest('aside').querySelector('button[aria-current="true"] [aria-label="Works on its own branch"]')`), 'The worktree chat has no branch icon');
  step('chat list: + starts a chat in the project, and a worktree chat shows a branch icon under its repository');

  await evaluate(`localStorage.removeItem(${JSON.stringify(allFlag)}); true`);
  await api('deleteSession', secondChat);
  await api('deleteSession', fresh.sessionName);
  await showCodeChat(S.codeChat);
}
