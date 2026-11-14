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
  // The pull-request group (which runs before this one) removes the worktree of the chat the worktree group made,
  // so a chat that has none gets a new chat with one.
  if (!(await evaluate('window.agentApi.getState()')).worktree?.enabled) {
    await evaluate(`window.agentApi.newSession('build')`);
    await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(S.repoProject)})`);
    S.worktreeChat = (await evaluate('window.agentApi.getState()')).sessionName;
    assert.ok(await api('enableWorktree'), 'A new chat in the repository can get a worktree');
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).worktree?.enabled, 'The new chat did not get a worktree');
    // The list learns where a chat works when its first turn starts.
    S.script = []; S.reply = 'Noted.';
    await evaluate(`window.agentApi.sendMessage('hello from the worktree')`);
    await idle();
  }
  await waitFor(async () => (await header()) === basename(S.repoProject), 'A worktree chat is listed under its repository');
  // Back to every folder, the default.
  await openSwitcher();
  assert.equal(await pick('All folders'), true, 'The switcher offers All folders');
  await waitFor(async () => (await header()) === 'All folders' && (await rowCount()) > 1, 'All folders did not list every folder\'s chats');
  await waitFor(() => evaluate(`!!document.querySelector('[data-chat-list-header]').closest('aside').querySelector('button[aria-current="true"] [aria-label="Works on its own branch"]')`), 'The worktree chat has no branch icon');
  step('chat list: + starts a chat in the project, and a worktree chat shows a branch icon under its repository');

  // ---- A fork is listed under the chat it came from ---------------------------------------------------
  const fork = S.forked.sessionName;
  assert.equal((await api('listChatPlaces'))[fork]?.parent, S.keptChat, 'The host remembers which chat a fork came from');
  await showCodeChat(S.keptChat);
  // Other groups may have forks of their own listed under other chats; only this chat's forks are counted.
  const parentTitle = (await api('listSessions')).find(chat => chat.name === S.keptChat)?.title;
  const forksUnderParent = () => evaluate(`[...document.querySelector('[data-chat-list-header]').closest('aside').querySelectorAll('ul[aria-label^="Chats under"]')].filter(ul => ul.getAttribute('aria-label') === ${JSON.stringify(`Chats under ${parentTitle}`)}).reduce((count, ul) => count + ul.children.length, 0)`);
  const forkToggle = expanded => `[...document.querySelector('[data-chat-list-header]').closest('aside').querySelectorAll('button[aria-expanded="${expanded}"][aria-label*="forked from"]')].find(button => button.getAttribute('aria-label').includes(${JSON.stringify(parentTitle)}))`;
  await waitFor(async () => (await forksUnderParent()) === 1, 'The fork is not listed under its parent');
  assert.equal(await evaluate(`!!document.querySelector('ul[aria-label^="Chats under"] [aria-label="Works on its own branch"]')`), true, 'The fork works in its own worktree, so it has the branch icon');
  await shot('chat-list-forks');
  await evaluate(`${forkToggle(true)}.click(); true`);
  await waitFor(async () => (await forksUnderParent()) === 0, 'The arrow did not fold the forks away');
  await evaluate(`${forkToggle(false)}.click(); true`);
  await waitFor(async () => (await forksUnderParent()) === 1, 'The arrow did not show the forks again');
  // Open the fork with its parent folded: the list never hides the chat you are in.
  await evaluate(`${forkToggle(true)}.click(); true`);
  await openChat(fork);
  await waitFor(async () => (await forksUnderParent()) === 1, 'The open fork must stay visible under a folded parent');
  await evaluate(`${forkToggle(true)}?.click(); true`);
  step('chat list: a fork is listed under the chat it came from, and the arrow folds it away');

  // ---- Design and Diagram: the folder; Finance: the workspace -----------------------------------------
  const made = [];
  for (const [mode, setFolder, allLabel] of [['design', 'setDesignWorkspace', 'All folders'], ['diagram', 'setDiagramWorkspace', 'All folders']]) {
    const flag = `flexcrew.chatList.allProjects.v1.${mode}`;
    await evaluate(`localStorage.removeItem(${JSON.stringify(flag)}); true`);
    const folder = realpathSync(mkdtempSync(join(home, `${mode}-`)));
    await evaluate(`window.agentApi.newSession(${JSON.stringify(mode)})`);
    await waitFor(async () => (await state()).agentMode === mode, `The ${mode} chat did not open`);
    await api(setFolder, folder);
    made.push((await state()).sessionName);
    S.reply = `Reply in the ${mode} folder.`;
    S.script = [];
    await evaluate(`window.agentApi.sendMessage('a turn in the ${mode} folder')`);
    await idle();
    await waitFor(async () => (await header()) === allLabel, `The ${mode} list does not start with every folder`);
    await waitFor(() => evaluate(`document.querySelector('section[aria-label=${JSON.stringify(basename(folder))}]')?.querySelectorAll('li').length === 1`), `The ${mode} chat is not listed under its folder`);
    await openSwitcher();
    assert.equal(await pick(basename(folder)), true, `The ${mode} switcher lists the folder`);
    await waitFor(async () => (await header()) === basename(folder), `The ${mode} header did not name the chosen folder`);
    assert.equal(await rowCount(), 1, `Only that folder's ${mode} chat is listed`);
    await shot(`chat-list-${mode}`);
    await evaluate(`localStorage.removeItem(${JSON.stringify(flag)}); true`);
    step(`chat list: a ${mode} chat is listed under its folder, and the switcher narrows the list to it`);
  }

  const workspace = await evaluate(`window.agentApi.saveFinanceWorkspace({
    name: 'Household budget', source: 'fixture.csv', data: { currency: 'USD',
      records: [{ sourceRow: 2, date: '2026-01-01', description: 'Test sale', category: 'Sales', type: 'income', amount: 10000 }],
      duplicateRows: [] }, budgets: [], scenarios: []
  })`);
  await api('selectFinanceWorkspace', workspace.id);
  await waitFor(async () => (await state()).sessionName === `finance-${workspace.id}`, 'The Finance workspace chat did not open');
  await waitFor(async () => (await header()) === 'Household budget', 'The Finance header did not name the open workspace');
  await openSwitcher();
  const financeOffered = await evaluate(`[...document.querySelectorAll('[role="menu"][aria-label="Projects"] button')].map(b => b.textContent.trim())`);
  assert.ok(financeOffered.some(text => text.startsWith('Household budget')), `The Finance switcher lists the workspace: ${financeOffered.join(' | ')}`);
  assert.equal(financeOffered.some(text => text.startsWith('All')), false, 'Finance has no "all" entry: its list is never narrowed');
  await shot('chat-list-finance');
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.body.click(); true`);
  step('chat list: Finance names the open workspace and lists the workspaces');

  await evaluate(`localStorage.removeItem(${JSON.stringify(allFlag)}); true`);
  await showCodeChat(S.codeChat);
  for (const name of made) await api('deleteSession', name);
  await api('deleteSession', secondChat);
  await api('deleteSession', fresh.sessionName);
  await showCodeChat(S.codeChat);
}
