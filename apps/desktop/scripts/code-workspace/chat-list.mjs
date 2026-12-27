import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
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

  // ---- Several pull requests per chat: one icon with how many, each in the row menu ----------------
  // The folder becomes a repository whose origin is on GitHub, but `gh` is a stand-in script put first
  // on the PATH (this test runs inside the app, so the app sees it too): nothing reaches the network.
  // Pull requests are linked from what the commands printed, and only once the host knows them (7 and 8).
  const fakeBin = mkdtempSync(join(home, 'fake-gh-'));
  const fakeGh = join(fakeBin, 'gh');
  writeFileSync(fakeGh, `#!/bin/sh
case "$1 $2" in
  "auth status") exit 0 ;;
  "pr view")
    case "$3" in
      7|8) printf '{"number":%s,"url":"https://github.com/example/project/pull/%s","title":"Change %s","state":"OPEN","isDraft":false,"headRefName":"feat/%s","baseRefName":"main"}' "$3" "$3" "$3" "$3"; exit 0 ;;
      *) echo "no pull requests found" >&2; exit 1 ;;
    esac ;;
esac
exit 1
`);
  chmodSync(fakeGh, 0o755);
  const pathBefore = process.env.PATH;
  process.env.PATH = `${fakeBin}:${pathBefore}`;
  t.gitRun(second, 'init', '-q');
  t.gitRun(second, 'remote', 'add', 'origin', 'https://github.com/example/project.git');
  const modeBefore = (await state()).permissionMode ?? 'ask';
  await evaluate(`window.agentApi.setPermissionMode('act')`);
  S.script = [
    { tool: 'run_shell', args: { command: 'git push -h >/dev/null 2>&1; echo "Created https://github.com/example/project/pull/7"' } },
    { tool: 'run_shell', args: { command: 'git push -h >/dev/null 2>&1; echo "Created https://github.com/example/project/pull/8 and https://github.com/someone/else/pull/9"' } },
    { tool: 'run_shell', args: { command: 'echo "see https://github.com/example/project/pull/10"' } },
    'Opened two pull requests: https://github.com/example/project/pull/7 and https://github.com/example/project/pull/8',
  ];
  await evaluate(`window.agentApi.sendMessage('open the two pull requests')`);
  await idle();
  S.script = [];
  await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
  await waitFor(async () => ((await api('chatPullRequestsAll'))[secondChat] ?? []).length >= 2, 'Both pull requests the commands opened must be linked to the chat');
  const linked = (await api('chatPullRequestsAll'))[secondChat];
  assert.deepEqual(linked.map(entry => entry.number), [7, 8], 'Only this repository\'s pull requests, and only from commands that open one, are linked');
  const badge = `document.querySelector('section[aria-label=${JSON.stringify(basename(second))}] [data-pr-count]')`;
  await waitFor(() => evaluate(`${badge}?.getAttribute('data-pr-count') === '2'`), 'The chat row must show one pull request icon with the count 2');
  assert.equal(await evaluate(`${badge}.textContent.trim()`), '2', 'The count must be visible beside the icon');
  assert.ok((await evaluate(`${badge}.getAttribute('aria-label')`)).includes('example/project#7'), 'The icon must name every pull request');
  // The reply's links are chips that name the pull request.
  await waitFor(() => evaluate(`!!document.querySelector('[data-pull-request-chip="example/project#8"]')`), 'A pull request link in a reply must be drawn as a chip');
  // A pull request of another repository cannot be linked by hand; one of this repository is checked with the host first.
  assert.match(await t.refused('linkChatPullRequest', secondChat, 'https://github.com/someone/else/pull/9'), /not in this chat's repository/);
  assert.match(await t.refused('linkChatPullRequest', secondChat, 'hello'), /address/);
  assert.deepEqual((await api('unlinkChatPullRequest', secondChat, 'https://github.com/example/project/pull/7')).map(entry => entry.number), [8]);
  await waitFor(() => evaluate(`${badge}?.getAttribute('data-pr-count') === '1'`), 'Unlinking must update the row');
  process.env.PATH = pathBefore;
  await shot('chat-list-pull-requests');
  step('chat pull requests: a chat keeps every pull request its commands opened (only its own repository), the row shows the count, replies show chips, and unlinking updates the row');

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

  // ---- Groups and nesting the user makes, from the row menu ---------------------------------------------
  // Renamed first: the list reads titles again when another chat is opened.
  await api('renameSession', fresh.sessionName, 'Release notes chat');
  // One turn, so the host knows the chat's project (a chat is offered as a parent only within its project).
  await openChat(fresh.sessionName);
  S.reply = 'Noted.';
  await evaluate("window.agentApi.sendMessage('a turn so this chat has a project')");
  await idle();
  // A second chat in the same folder to nest it under (a chat is offered as a parent only within its project).
  await api('newSession', 'build', { keepWorkspace: true });
  const host = (await state()).sessionName;
  await api('renameSession', host, 'Main project chat');
  S.reply = 'Noted.';
  await evaluate("window.agentApi.sendMessage('a turn in the parent chat')");
  await idle();
  await showCodeChat(S.codeChat);
  const aside = `document.querySelector('[data-chat-list-header]').closest('aside')`;
  const rowMenu = title => evaluate(`(() => { const b = ${aside}.querySelector('button[aria-label=${JSON.stringify(`Options for ${title}`)}]'); b?.click(); return !!b; })()`);
  const choose = text => evaluate(`(() => { const b = [...document.querySelectorAll('[role="menu"] button, [role="dialog"] button')].find(x => x.textContent.trim().startsWith(${JSON.stringify(text)})); b?.click(); return !!b; })()`);
  const inGroup = (group, title) => evaluate(`!!${aside}.querySelector('[role="group"][aria-label=${JSON.stringify(group)}] button[aria-label=${JSON.stringify(`Options for ${title}`)}]')`);
  await waitFor(() => rowMenu('Release notes chat'), 'The chat row has no options button');
  assert.ok(await choose('Move to group'), 'The row menu offers Move to group');
  await waitFor(() => evaluate(`!!document.querySelector('input[aria-label="Group name"]')`), 'The group dialog did not open');
  await evaluate(`(() => { const input = document.querySelector('input[aria-label="Group name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Release work'); input.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  assert.ok(await choose('Move'), 'The dialog has a Move button');
  await waitFor(() => inGroup('Release work', 'Release notes chat'), 'The chat is not listed under its group');
  assert.equal((await api('listChatPlaces'))[fresh.sessionName]?.group, 'Release work', 'The host keeps the group');
  await shot('chat-list-groups');
  step('chat groups: Move to group puts a chat under a named group in its project');

  await rowMenu('Release notes chat');
  assert.ok(await choose('Nest under'), 'The row menu offers Nest under a chat');
  await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"] ul[aria-label="Chats to nest under"]')`), 'The nest dialog did not list chats');
  assert.ok(await choose('Main project chat'), 'The other chat of the project is offered');
  assert.ok(await choose('Nest'), 'The dialog has a Nest button');
  await waitFor(() => evaluate(`!!${aside}.querySelector('ul[aria-label="Chats under Main project chat"] button[aria-label="Options for Release notes chat"]')`), 'The chat is not listed under the chat it was nested under');
  assert.equal((await api('listChatPlaces'))[fresh.sessionName]?.parent, host, 'The host keeps the parent');
  await shot('chat-list-nested');
  await rowMenu('Release notes chat');
  assert.ok(await choose('Show on its own'), 'A nested chat can be shown on its own again');
  await waitFor(async () => !(await api('listChatPlaces'))[fresh.sessionName]?.parent, 'The parent link was not removed');
  await rowMenu('Release notes chat');
  assert.ok(await choose('Remove from'), 'A grouped chat can leave its group');
  await waitFor(async () => !(await inGroup('Release work', 'Release notes chat')) && !(await api('listChatPlaces'))[fresh.sessionName]?.group, 'The chat did not leave its group');
  await api('renameSession', fresh.sessionName, null);
  await api('deleteSession', host);
  step('chat groups: Nest under a chat lists it under another chat, and both can be undone from the menu');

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
