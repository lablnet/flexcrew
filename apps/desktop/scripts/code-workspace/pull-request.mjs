import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `pull-request` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function pullRequest(t) {
  const { S, api, evaluate, gitRun, openChat, project, refused, shot, sideReplies, step, waitFor } = t;
  // ---- Pull request bar (no network: a repository without a remote, then a host without an adapter)
  let prView = await api('pullRequestStatus');
  assert.equal(prView.mode, 'none');
  assert.match(prView.reason, /origin/, 'Without a remote the bar must say why there is no pull request');
  gitRun(S.worktreeDir, 'remote', 'add', 'origin', 'https://git.example.com/example/project.git');
  prView = await api('pullRequestStatus');
  assert.equal(prView.mode, 'browser', 'A host without an adapter offers push and open page');
  assert.equal(prView.hostKind, 'unknown', 'A self-hosted name FlexCrew cannot guess is asked about');
  assert.equal(prView.branch, `flexcrew/${S.worktreeChat}`);
  assert.equal(prView.autoFix, false, 'Auto-fix is off until the user turns it on');
  await evaluate(`document.querySelector('button[aria-label="Changes"]').click()`);
  await waitFor(() => evaluate(`document.querySelector('section[aria-label="Pull request"]')?.innerText.includes('Push and open page') ?? false`), 'The pull request bar did not appear in Changes');
  await shot('pull-request-bar');
  // The Auto-fix offer is only for an open pull request: none here, so no card; and the status call serves only the chat it names.
  assert.equal(await evaluate(`!!document.querySelector('[data-testid="auto-fix-offer"]')`), false, 'Without an open pull request Auto-fix must not be offered');
  assert.match(await refused('pullRequestStatus', 'some-other-chat'), /no longer open/);
  // The assistant drafts the text into the form; nothing is pushed or created by that.
  await evaluate(`[...document.querySelectorAll('section[aria-label="Pull request"] button')].find(b => b.textContent.includes('Push and open page')).click()`);
  await waitFor(() => evaluate(`!!document.querySelector('input[aria-label="Pull request title"]')`), 'The create form did not open');
  sideReplies.push('{"title":"Add the feature file","body":"Adds feature.txt so the chat has something to review."}');
  await evaluate(`[...document.querySelectorAll('section[aria-label="Pull request"] button')].find(b => b.textContent.trim() === 'Draft with assistant').click()`);
  await waitFor(() => evaluate(`document.querySelector('input[aria-label="Pull request title"]')?.value === 'Add the feature file'`), 'The assistant\'s draft did not fill the title');
  assert.ok(await evaluate(`document.querySelector('textarea[aria-label="Pull request description"]').value.includes('Adds feature.txt')`), 'The draft must fill the description');
  await evaluate(`[...document.querySelectorAll('section[aria-label="Pull request"] button')].find(b => b.textContent.trim() === 'Cancel').click()`);
  // A self-hosted server is named once, and the answer is remembered for that host.
  await waitFor(() => evaluate(`!!document.querySelector('select[aria-label="Kind of Git server"]')`), 'The bar did not ask what kind of server this is');
  assert.match(await refused('setPullRequestHostKind', 'git.example.com', 'unknown'), /Choose/);
  assert.match(await refused('setPullRequestHostKind', 'Not A Host', 'gitea'), /server name/);
  prView = await api('setPullRequestHostKind', 'git.example.com', 'bitbucket-cloud');
  assert.equal(prView.hostKind, 'bitbucket-cloud', 'The answer must be used straight away');
  assert.equal(prView.mode, 'browser', 'Bitbucket without an access token still only pushes and opens the page');
  assert.match(prView.reason, /BITBUCKET_ACCESS_TOKEN/, 'The bar must say how to sign in to Bitbucket');
  assert.equal((await evaluate('window.agentApi.getSettings()')).preferences.gitHostKinds['git.example.com'], 'bitbucket-cloud', 'The answer is saved in the preferences');
  await evaluate(`document.querySelector('button[aria-label="Close changes"]').click()`);
  // Issues are offered only where FlexCrew can read them; otherwise the picker says why.
  const issuesHere = await api('issuesAvailability');
  assert.equal(issuesHere.available, false);
  assert.ok(issuesHere.reason.length > 10, 'The picker must explain why issues are not offered');
  await api('setPullRequestHostKind', 'git.example.com', 'gitea');
  gitRun(S.worktreeDir, 'remote', 'remove', 'origin');
  step('pull request: the Changes view explains a missing remote and offers push-and-open for a host without an adapter; issues say why they are not offered');

  // The chat finds its worktree again whatever folder is selected.
  await openChat(S.chatB);
  await evaluate(`window.agentApi.newSession('build')`);
  await evaluate(`window.agentApi.setCodeWorkspace(${JSON.stringify(project)})`);
  assert.equal((await evaluate('window.agentApi.getState()')).worktree.available, false);
  await openChat(S.worktreeChat);
  S.state = await evaluate('window.agentApi.getState()');
  assert.equal(S.state.projectRoot, S.worktreeDir, 'Reopening the chat must reopen its worktree');
  assert.equal(S.state.codeWorkspaceFolder, S.repoProject);
  assert.equal(S.state.worktree.enabled, true);
  step('worktree: a chat reopens in its own worktree whatever folder was selected in between');

  // Removing it: refused for the open chat, and work is never deleted without exact confirmation.
  assert.match(await refused('cleanupWorktree', S.worktreeChat), /Open another chat first/);
  await openChat(S.chatB);
  const asked = await api('cleanupWorktree', S.worktreeChat);
  assert.equal(asked.status, 'needs-confirmation');
  assert.ok(asked.lines.join('\n').includes('feature.txt'), 'The confirmation must list what would be lost');
  assert.equal(existsSync(join(S.worktreeDir, 'feature.txt')), true);
  const stale = await api('cleanupWorktree', S.worktreeChat, { uncommitted: [], unpushed: [] });
  assert.equal(stale.status, 'needs-confirmation', 'A confirmation for a different state must not delete anything');
  assert.match(await refused('cleanupWorktree', S.worktreeChat, { uncommitted: 'x' }), /Invalid confirmation/);
  assert.equal(existsSync(S.worktreeDir), true);
  assert.deepEqual(await api('cleanupWorktree', S.worktreeChat, asked.work), { status: 'removed', branch: `flexcrew/${S.worktreeChat}` });
  assert.equal(existsSync(S.worktreeDir), false);
  assert.equal(gitRun(S.repoProject, 'branch', '--list', `flexcrew/${S.worktreeChat}`), '');
  assert.deepEqual(await api('cleanupWorktree', S.worktreeChat), { status: 'none' });
  await openChat(S.chatA);
  step('worktree: removal is refused for the open chat and deletes work only after exactly that loss is confirmed');
}
