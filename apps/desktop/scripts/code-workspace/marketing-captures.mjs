import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The `marketing-captures` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * It is not a check: it builds a believable sample project ("acme-shop") with chats in every state,
 * then takes the pictures the marketing site uses for "Parallel chats, worktrees and the model race".
 * Run it with `FLEXCREW_TEST_SHOTS=<folder> node scripts/test-code-workspace.mjs --only marketing-captures`.
 * `t` carries the harness helpers; `S` is the state groups share.
 */
export default async function marketingCaptures(t) {
  const { S, activity, api, endpoint, evaluate, gitRun, idle, requestModels, setComposer, setLimits, shot, sleep, step, toggleSelector, waitFor } = t;
  const state = () => evaluate('window.agentApi.getState()');

  // ---- A small project in a Git repository ------------------------------------------------------
  const acme = join(realpathSync(mkdtempSync(join(tmpdir(), 'shots-'))), 'acme-shop');
  mkdirSync(join(acme, 'src'), { recursive: true });
  writeFileSync(join(acme, 'src', 'cart.js'), 'export function cartTotal(items) {\n  return items.reduce((sum, item) => sum + item.price * item.qty, 0);\n}\n\nexport function applyDiscount(total, code) {\n  return code === \'SAVE10\' ? total * 0.9 : total;\n}\n');
  writeFileSync(join(acme, 'src', 'orders.js'), 'import { cartTotal } from \'./cart.js\';\n\nexport function createOrder(user, items) {\n  return { user, items, total: cartTotal(items) };\n}\n');
  writeFileSync(join(acme, 'package.json'), '{ "name": "acme-shop", "type": "module" }\n');
  gitRun(acme, 'init', '-q');
  gitRun(acme, 'add', '.');
  gitRun(acme, 'commit', '-q', '-m', 'Initial storefront');

  // Models that read like real choices in the picker and the race dialog.
  await evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.saveProvider({id:'compatible',model:'demo-fast',endpoint:${JSON.stringify(endpoint)},apiKey:'local-fixture-key',sessionOnly:true,enabledModels:['demo-fast','demo-pro','demo-local'],revision:s.revision,makeDefault:true});return true;})()`);
  // Chats start in Act mode so race candidates never wait for an approval; the one chat that should ask is set to Ask below.
  await setLimits({ maxRunningSessions: 6, permissionMode: 'act' });

  /** A new Code chat in the sample project with its own worktree, titled the way a person would. */
  let firstChat = true;
  const newChat = async title => {
    await evaluate(`window.agentApi.newSession('build', { keepWorkspace: ${!firstChat} })`);
    if (firstChat) await api('setCodeWorkspace', acme);
    firstChat = false;
    await waitFor(() => evaluate(`!!document.querySelector(${JSON.stringify(toggleSelector)})`), 'The Worktree toggle did not appear');
    await evaluate(`document.querySelector(${JSON.stringify(toggleSelector)}).click()`);
    await waitFor(async () => (await state()).worktree?.enabled, 'The worktree was not created');
    const name = (await state()).sessionName;
    await api('renameSession', name, title);
    return name;
  };
  /** Sends a message and waits until the model fixture has the request, so the next scripted step is not taken by it. */
  const send = async text => {
    const before = requestModels.length;
    void evaluate(`window.agentApi.sendMessage(${JSON.stringify(text)})`);
    await waitFor(() => requestModels.length > before, 'The model did not get the request');
  };

  // ---- Three chats in three states, then the one that stays open ---------------------------------
  // 1. Finished while the user was elsewhere.
  S.script = [{ hold: 'Totals now round to whole cents, and I added a test for 0.1 + 0.2.' }];
  const finished = await newChat('Fix rounding in order totals');
  await send('Order totals show 59.989999. Round them to cents.');
  await waitFor(async () => (await activity()).running.includes(finished), 'The first chat did not start working');

  // 2. Waiting for the user: it asked to run a command.
  S.script = [{ tool: 'run_shell', args: { command: 'npm test -- discount' } }, 'Added tests for the discount codes.'];
  const waiting = await newChat('Plan tests for discount codes');
  await evaluate(`window.agentApi.setPermissionMode('ask')`);
  await send('Plan and add tests for the discount codes.');
  // While it is open the request shows inside the chat; it moves to the inbox once the user leaves.
  await waitFor(() => evaluate(`document.body.innerText.includes('npm test')`), 'The second chat did not ask for approval');
  S.releaseHeld();
  await waitFor(async () => !(await activity()).running.includes(finished), 'The first chat did not finish');

  // 3. Still working in the background.
  S.script = [{ hold: 'The guard is in. Negative and fractional quantities now throw a RangeError.' }];
  const working = await newChat('Add cart quantity validation');
  await waitFor(async () => (await activity()).waiting.some(w => w.sessionName === waiting), 'The second chat is not waiting in the background');
  await send('Add validation so a negative quantity in the cart throws an error.');
  await waitFor(async () => (await activity()).running.includes(working), 'The third chat did not start working');

  // 4. The chat that is open, with a real-looking answer.
  S.script = [];
  S.reply = 'Acme Shop is a small storefront with two modules:\n\n- `src/cart.js` — totals and discount codes (`cartTotal`, `applyDiscount`)\n- `src/orders.js` — builds an order from a user and their cart items\n\nThere are no tests yet, and `cartTotal` trusts every quantity it receives. I would start there:\n\n1. Reject negative or non-integer quantities\n2. Add unit tests for the discount codes\n3. Cover `createOrder` with a snapshot of the order shape';
  await newChat('Summarize the project');
  await send('Give me a quick summary of this project');
  await waitFor(async () => !(await state()).processing, 'The open chat did not finish');

  // Narrow the list to the sample project so no test leftovers show.
  await evaluate(`document.querySelector('[data-chat-list-header] button[aria-haspopup="menu"][aria-label^="Project"]').click(); true`);
  await evaluate(`(() => { const item = [...document.querySelectorAll('[role="menu"][aria-label="Projects"] button')].find(b => b.textContent.trim().startsWith('acme-shop')); item?.click(); return !!item; })()`);
  await setComposer('');
  await sleep(800);
  await shot('parallel-overview');
  step('captures: chat list with a working, a waiting and a finished chat, each in its own worktree');

  // ---- A new chat with the Worktree switch on, and the Race button beside it ---------------------
  S.releaseHeld();
  await waitFor(async () => !(await activity()).running.includes(working), 'The background chat did not finish');
  await evaluate(`window.agentApi.newSession('build', { keepWorkspace: true })`);
  await waitFor(() => evaluate(`!!document.querySelector(${JSON.stringify(toggleSelector)})`), 'The Worktree toggle did not appear');
  await setComposer('');
  await sleep(400);
  await shot('parallel-worktree-off');
  await evaluate(`document.querySelector(${JSON.stringify(toggleSelector)}).click()`);
  await waitFor(async () => (await state()).worktree?.enabled, 'The worktree was not created');
  await sleep(600);
  await shot('parallel-worktree-on');
  step('captures: message box with the Worktree switch on and its branch');

  // ---- The race dialog, then its results ---------------------------------------------------------
  await evaluate(`window.agentApi.newSession('build', { keepWorkspace: true })`);
  await waitFor(() => evaluate(`!!document.querySelector('button[aria-label="Race models"]')`), 'The Race button did not appear');
  await evaluate(`document.querySelector('button[aria-label="Race models"]').click()`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"] input[type="checkbox"]')`), 'The race dialog did not open');
  for (const model of ['demo-fast', 'demo-pro', 'demo-local']) {
    await evaluate(`(() => { const label = [...document.querySelectorAll('[role="dialog"] label')].find(l => l.textContent.trim().includes(${JSON.stringify(model)})); label?.querySelector('input').click(); return !!label; })()`);
  }
  await evaluate(`(() => { const box = document.querySelector('[role="dialog"] textarea[aria-label="Task"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'Add rate limiting to the public API routes, with tests. Keep the existing middleware order.'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(500);
  await shot('parallel-race-dialog');

  const files = [
    { tool: 'write_file', args: { path: 'src/rateLimit.js', content: 'const hits = new Map();\n\nexport function rateLimit({ limit = 60, windowMs = 60000 } = {}) {\n  return (req, res, next) => {\n    const key = req.ip;\n    const now = Date.now();\n    const recent = (hits.get(key) ?? []).filter(t => now - t < windowMs);\n    if (recent.length >= limit) return res.status(429).end();\n    hits.set(key, [...recent, now]);\n    next();\n  };\n}\n' } },
    { tool: 'write_file', args: { path: 'src/rateLimit.js', content: 'export const rateLimit = () => (req, res, next) => next();\n' } },
    { tool: 'write_file', args: { path: 'src/rateLimit.js', content: 'export function rateLimit(limit = 100) {\n  let count = 0;\n  return (req, res, next) => {\n    if (++count > limit) return res.status(429).end();\n    next();\n  };\n}\n\nsetInterval(() => {}, 60000).unref();\n' } },
  ];
  S.script = [...files, 'Added rate limiting.', 'Added rate limiting.', 'Added rate limiting.'];
  await evaluate(`document.querySelector('[role="dialog"] button[type="submit"]').click()`);
  // Starting a race closes the dialog and opens the last candidate. Wait until every candidate has answered
  // (the chat waiting for approval counts as running, so count the model's requests instead).
  await sleep(11000);
  await waitFor(async () => !(await state()).processing, 'The open candidate did not finish', 60000);
  // Reopen the race from the command palette: inside a candidate's chat it shows the results.
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })); true`);
  await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"] input')`), 'The command palette did not open');
  await evaluate(`(() => { const box = document.querySelector('[role="dialog"] input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'race'); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(600);
  await waitFor(() => evaluate(`(() => { const item = [...document.querySelectorAll('[role="dialog"] [role="option"], [role="dialog"] button, [role="dialog"] li')].find(e => /Race models/i.test(e.textContent)); if (!item) return false; item.click(); return true; })()`), 'The palette has no race entry');
  await waitFor(() => evaluate(`(() => { const text = document.querySelector('[role="dialog"]')?.innerText ?? ''; return /Race results/.test(text) && !/working|starting/i.test(text); })()`), 'The race results did not show', 60000);
  await sleep(800);
  await shot('parallel-race-results');
  step('captures: race dialog with three models chosen, and the results side by side');
  assert.ok(true);
  void idle;
}
