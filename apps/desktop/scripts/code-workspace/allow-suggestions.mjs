import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `allow-suggestions` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 *
 * In Ask mode a read-only command asks each time. After the user allowed it three times, the
 * approval offers to always allow that kind of command. Taking the offer runs the command and
 * later ones of the same kind without asking, while a command that writes still asks.
 */
export default async function allowSuggestions(t) {
  const { S, evaluate, home, idle, showCodeChat, step, toolResults, waitFor } = t;
  await showCodeChat(S.codeChat);
  const state = () => evaluate('window.agentApi.getState()');
  const modeBefore = (await state()).permissionMode ?? 'ask';
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  const card = `document.querySelector('[data-testid="inline-approval"]')`;
  const offer = `document.querySelector('[data-testid="allow-suggestion"]')`;
  const clickInCard = text => evaluate(`Array.from(${card}.querySelectorAll('button')).find(button => button.textContent.trim() === ${JSON.stringify(text)}).click(); true`);
  /** Starts a turn that runs one command and waits until it asks (true) or finishes without asking (false). */
  const run = async command => {
    S.script = [{ tool: 'run_shell', args: { command } }, 'Ran it.'];
    void evaluate(`window.agentApi.sendMessage(${JSON.stringify(`run ${command}`)})`);
    await waitFor(async () => (await evaluate(`!!${card}`)) || (!(await state()).processing && S.script.length === 0), `"${command}" neither asked nor finished`);
    return evaluate(`!!${card}`);
  };
  const rulesFiles = () => (existsSync(join(home, 'projects')) ? readdirSync(join(home, 'projects')).map(name => join(home, 'projects', name, 'permissions.json')).filter(existsSync) : []);
  try {
    // ---- Three approvals, no offer yet ----------------------------------------------------------
    for (let count = 1; count <= 3; count++) {
      assert.equal(await run('ls -la'), true, 'A read-only command must ask in Ask mode');
      await new Promise(done => setTimeout(done, 250));
      assert.equal(await evaluate(`!!${offer}`), false, `No offer before the command was allowed three times (approval ${count})`);
      await clickInCard('Allow once');
      await idle();
    }

    // ---- The fourth time: the offer -------------------------------------------------------------
    assert.equal(await run('ls'), true, 'The fourth request must still ask');
    await waitFor(() => evaluate(`!!${offer}`), 'After three approvals the card must offer to always allow the command');
    assert.equal(await evaluate(`${offer}.textContent`), 'Always allow “ls” (read only)');
    const before = toolResults.length;
    await evaluate(`${offer}.click(); true`);
    await idle();
    assert.ok(toolResults.slice(before).some(result => result.includes('Exit: 0')), 'Taking the offer must run the command that was waiting');
    const saved = rulesFiles().map(file => JSON.parse(readFileSync(file, 'utf8'))).find(rules => Array.isArray(rules.allowReadOnly));
    assert.deepEqual(saved?.allowReadOnly, ['ls'], 'The family must be saved to the project\'s rules, and nothing else');

    // ---- From now on: the same kind runs, anything else still asks -------------------------------
    assert.equal(await run('ls -la .'), false, 'The same kind of command must run without asking');
    assert.equal((await state()).processing, false);
    assert.equal(await run('ls > listing.txt'), true, 'A command that writes must still ask, though it starts with an allowed word');
    await new Promise(done => setTimeout(done, 250));
    assert.equal(await evaluate(`!!${offer}`), false, 'A command that writes is never offered');
    await clickInCard('Deny');
    await idle();
    assert.equal(await run('cat package.json'), true, 'Another read-only command must still ask until it has been allowed often enough');
    await clickInCard('Deny');
    await idle();
    // ---- The saved rule is listed, and removing it makes the command ask again ------------------
    const dialog = `document.querySelector('[aria-label="Project housekeeping"]')`;
    const entry = `Array.from(document.querySelectorAll('[role="option"], [cmdk-item]')).find(item => item.textContent.includes('Approval rules and specialist branches'))`;
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true })); true`);
    await waitFor(() => evaluate(`!!${entry}`), 'The command palette must offer the approval rules');
    await evaluate(`${entry}.click(); true`);
    await waitFor(() => evaluate(`!!${dialog} && ${dialog}.querySelectorAll('[data-testid="saved-rule"]').length === 1`), 'The dialog must list the saved rule');
    assert.ok(await evaluate(`${dialog}.querySelector('[data-testid="saved-rule"]').textContent.includes('ls') && ${dialog}.querySelector('[data-testid="saved-rule"]').textContent.includes('Always allowed while it only reads')`), 'The rule must say what it allows');
    assert.ok(await evaluate(`window.agentApi.savedRules('code-some-other-chat').then(() => false, () => true)`), 'Another chat\'s rules must not be readable');
    await evaluate(`${dialog}.querySelector('button[aria-label="Remove the rule for ls"]').click(); true`);
    await waitFor(() => evaluate(`${dialog}.querySelectorAll('[data-testid="saved-rule"]').length === 0`), 'Removing must take the rule off the list');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await waitFor(() => evaluate(`!${dialog}`), 'The dialog did not close');
    assert.equal(await run('ls'), true, 'Once the rule is removed the command must ask again');
    await clickInCard('Deny');
    await idle();
    // The offer cannot be taken for an approval that has none, or that does not exist.
    assert.equal(await evaluate(`window.agentApi.approveReadOnlyAlways('no-such-approval')`), false);
    assert.equal(await evaluate(`window.agentApi.approvalSuggestion('no-such-approval')`), null);
  } finally {
    // Leave the mode and the project's rules as they were found.
    S.script = [];
    if (await evaluate(`!!${card}`)) { await clickInCard('Deny'); await idle(); }
    for (const file of rulesFiles()) {
      const rules = JSON.parse(readFileSync(file, 'utf8'));
      delete rules.allowReadOnly;
      writeFileSync(file, JSON.stringify(rules));
    }
    await evaluate(`window.agentApi.setPermissionMode(${JSON.stringify(modeBefore)})`);
  }
  step('saved rules: the rule is listed in the dialog, and removing it makes the command ask again');
  step('allow suggestions: after three approvals of a read-only command the card offers to always allow that kind; taking it runs later ones without asking, while commands that write still ask');
}
