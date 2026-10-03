import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `code-review` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function codeReview(t) {
  const { S, api, clickButton, evaluate, home, idle, planned, refused, shot, sideReplies, step, waitFor } = t;
  // ---- /code-review: verified findings as a card ------------------------------------------------
  // Two side requests (review, then verification); neither carries tools, so they use `reply`.
  const reviewReplies = ['[{"file":"planned.txt","line":1,"severity":"high","summary":"The heading is missing.","failureScenario":"readers cannot tell what the file is"},{"file":"planned.txt","line":1,"severity":"low","summary":"Refuted idea."}]', '["F1"]'];
  const realReply = S.reply;
  sideReplies.push(...reviewReplies.splice(0));
  await evaluate(`window.agentApi.sendMessage('/code-review')`);
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Review findings"]')`), '/code-review did not draw a findings card', 15000);
  const findingsCard = await evaluate(`document.querySelector('section[aria-label="Review findings"]').innerText`);
  assert.ok(findingsCard.includes('1 finding') && findingsCard.includes('planned.txt:1') && findingsCard.includes('The heading is missing.'));
  assert.ok(!findingsCard.includes('Refuted idea.'), 'A finding the second pass refuted must not be shown');
  await shot('review-findings');
  // "Show" opens the Changes view on the finding's file.
  await evaluate(`[...document.querySelectorAll('section[aria-label="Review findings"] button')].find(b => b.textContent.trim() === 'Show').click()`);
  await waitFor(() => evaluate(`document.querySelector('nav[aria-label="Changed files"] button[aria-current="true"]')?.title === 'planned.txt'`), 'Show did not open the Changes view on the finding\'s file');
  await evaluate(`document.querySelector('button[aria-label="Close changes"]').click()`);
  await waitFor(() => evaluate(`!document.querySelector('nav[aria-label="Changed files"]')`), 'The Changes view did not close');
  const beforeFix = (await evaluate('window.agentApi.getState()')).messages.length;
  S.script = ['I added the heading.'];
  await clickButton('Fix this one');
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.length > beforeFix, 'Fix this one did not send a message');
  await idle();
  S.state = await evaluate('window.agentApi.getState()');
  assert.ok(S.state.messages.some(m => m.role === 'user' && String(m.content).includes('Fix this review finding') && String(m.content).includes('planned.txt:1 (high): The heading is missing.')), 'The fix request must be an ordinary user message naming the finding');
  assert.ok(await evaluate(`document.querySelector('section[aria-label="Review findings"]').innerText.includes('Fix requested')`));
  S.reply = realReply;
  step('/code-review: shows only verified findings as a card; "Fix this one" sends a normal message naming the finding');

  // Rejecting a change: refused when the file moved on after it was shown, otherwise undone.
  S.changed = await api('getSessionChanges');
  const shownChange = S.changed.files.find(f => f.path === 'planned.txt');
  writeFileSync(planned, 'edited after the pane was loaded\n');
  assert.deepEqual(await api('revertSessionFile', shownChange), { status: 'stale' });
  assert.equal(readFileSync(planned, 'utf8'), 'edited after the pane was loaded\n', 'A stale revert must write nothing');
  const fresh = (await api('getSessionChanges')).files.find(f => f.path === 'planned.txt');
  assert.deepEqual(await api('revertSessionFile', fresh), { status: 'reverted' });
  assert.equal(existsSync(planned), false, 'Reverting a file the chat created removes it');
  assert.match(await refused('revertSessionFile', { path: '../outside.txt', before: 'x', revision: '' }), /outside|cannot be changed/);
  assert.equal(readFileSync(join(home, 'outside.txt'), 'utf8'), 'outside');
  assert.match(await refused('revertSessionFile', { path: 'planned.txt' }), /Invalid file change/);
  step('changes pane: reverting a file is refused when it changed since it was shown, and never leaves the chat folder');
}
