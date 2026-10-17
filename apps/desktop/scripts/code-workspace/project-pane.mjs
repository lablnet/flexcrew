import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `project-pane` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 * It runs the project pane against a real index: SQLite in Electron, the built parse worker and grammars.
 */
export default async function projectPane(t) {
  const { S, evaluate, project, shot, sleep, step, waitFor } = t;
  const pane = 'aside[aria-label="Docked panes"] section[aria-label="Project"]';
  const text = () => evaluate(`document.querySelector('${pane}')?.textContent ?? ''`);
  const state = () => evaluate(`document.querySelector('${pane} [role="status"][data-state]')?.dataset.state ?? ''`);
  const click = label => evaluate(`(() => { const b = [...document.querySelectorAll('${pane} button')].find(b => b.textContent.trim() === ${JSON.stringify(label)}); if (!b || b.disabled) return false; b.click(); return true; })()`);
  const setSearch = value => evaluate(`(() => { const box = document.querySelector('${pane} input[type="search"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, ${JSON.stringify(value)}); box.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const results = () => evaluate(`[...document.querySelectorAll('${pane} ul[aria-label="Matching symbols"] li')].map(li => li.textContent.replace(/\\s+/g, ' ').trim())`);
  const savePreference = enabled => evaluate(`(async()=>{const s=await window.agentApi.getSettings();await window.agentApi.savePreferences({...s.preferences,codeIndexEnabled:${enabled},revision:s.revision});return true;})()`);

  // A small project: TypeScript, Python and Swift (all read with their own parser), a binary file and a file over 1 MB.
  const dir = join(project, 'idx');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'queue.ts'), 'export function pauseQueue() {\n  return 1;\n}\nexport class MessageQueue {\n  push() {}\n}\n');
  writeFileSync(join(dir, 'app.ts'), "import { pauseQueue } from './queue.js';\nexport function run() { return pauseQueue(); }\n");
  writeFileSync(join(dir, 'tools.py'), 'def compute_total(items):\n    return sum(items)\n');
  writeFileSync(join(dir, 'Greeter.swift'), 'func greet() -> Int { return 1 }\n');
  writeFileSync(join(dir, 'blob.ts'), 'export const a = 1;\0\0\0');
  writeFileSync(join(dir, 'huge.ts'), `export const big = "${'x'.repeat(1_100_000)}";`);

  await savePreference(true);
  await t.showCodeChat(S.codeChat);
  await evaluate(`window.__pushes = []; window.__stop = window.agentApi.onCodeIndexStatus(update => window.__pushes.push(update.status.state)); true`);
  await t.openInPanel('Project index');
  await waitFor(() => evaluate(`!!document.querySelector('${pane}')`), 'The Project pane did not dock');
  await waitFor(async () => (await state()) === 'ready', 'The index did not become ready', 60000);

  // ---- What the pane shows ---------------------------------------------------------------------------
  const shown = await text();
  assert.ok(shown.includes('Code index') && shown.includes('Ready'), `The card names the index and its state: ${shown.slice(0, 200)}`);
  for (const label of ['Files', 'Symbols', 'On disk']) assert.ok(shown.includes(label), `The stats show ${label}`);
  const tiles = await evaluate(`[...document.querySelectorAll('${pane} [aria-label="Index size"] > div')].map(d => d.textContent.trim())`);
  assert.ok(tiles.length === 3 && /^Files[\d,]+$/.test(tiles[0]) && /^Symbols[\d,]+$/.test(tiles[1]) && /^On disk[\d.]+ (KB|MB)$/.test(tiles[2]), `The tiles carry real numbers: ${JSON.stringify(tiles)}`);
  const languages = await evaluate(`[...document.querySelectorAll('${pane} section[aria-label="Languages"] li')].map(li => li.textContent.replace(/\\s+/g, ' ').trim())`);
  assert.ok(languages.some(row => row.startsWith('TypeScript') && row.endsWith('Full')), `TypeScript is read completely: ${JSON.stringify(languages)}`);
  assert.ok(languages.some(row => row.startsWith('Python') && row.endsWith('Full')), `Python is read completely: ${JSON.stringify(languages)}`);
  assert.ok(languages.some(row => row.startsWith('Swift') && row.endsWith('Full')), `Swift is read completely, with its own grammar: ${JSON.stringify(languages)}`);
  assert.ok(!languages.some(row => row.endsWith('Basic')), `No language is read with the simpler parser when every grammar is present: ${JSON.stringify(languages)}`);
  assert.ok(shown.includes('2 files skipped'), `The binary and the oversized file are counted as skipped: ${shown}`);
  await evaluate(`document.querySelector('${pane} details > summary').click(); true`);
  const problems = await evaluate(`document.querySelector('${pane} details').textContent`);
  assert.ok(problems.includes('idx/blob.ts') && problems.includes('Not text') && problems.includes('idx/huge.ts') && problems.includes('Too large'), `Each skipped file is listed with its reason: ${problems}`);
  assert.ok(shown.includes('What is this?') && shown.includes('stored on this computer') || shown.includes('on this computer'), 'The pane explains what the project index is');
  // Before anything is typed, the symbols of the project are listed rather than an empty box.
  await waitFor(async () => (await results()).length >= 3, 'The pane did not list the project symbols before a search', 10000);
  assert.ok((await text()).includes('All symbols'), 'The listing says what it shows');
  await shot('project-pane');
  step('project pane: state, real stats, per-language coverage (all Full), and the skipped files with their reasons');

  // ---- Updates are pushed ---------------------------------------------------------------------------
  const symbolsBefore = Number((await tiles)[1]?.replace(/\D/g, '') ?? 0) || Number(tiles[1].replace(/\D/g, ''));
  await evaluate(`window.__pushes.length = 0; true`);
  writeFileSync(join(dir, 'queue.ts'), 'export function pauseQueue() {\n  return 1;\n}\nexport function resumeQueue() {\n  return 2;\n}\nexport class MessageQueue {\n  push() {}\n}\n');
  await waitFor(async () => Number((await evaluate(`document.querySelector('${pane} [aria-label="Index size"] > div:nth-child(2)').textContent`)).replace(/\D/g, '')) > symbolsBefore, 'The pane did not follow a change to the project on its own', 15000);
  assert.ok((await evaluate('window.__pushes')).includes('ready'), 'The host pushed the new status to the window');
  step('project pane: a change to the project reaches the pane without polling');

  // ---- Search ---------------------------------------------------------------------------------------
  assert.ok(await evaluate(`document.querySelector('${pane} input[type="search"]') && !document.querySelector('${pane} input[type="search"]').disabled`), 'Search is available for a ready index');
  await setSearch('pause_queue');
  // The listing already holds pauseQueue, so wait for the search itself: its best match comes first.
  await waitFor(async () => (await results())[0]?.startsWith('pauseQueue'), 'A name in another style did not find the symbol', 10000);
  const first = (await results())[0];
  assert.ok(first.startsWith('pauseQueue') && first.includes('Function') && first.includes('idx/queue.ts:1'), `The best match is the function with its kind and place: ${first}`);
  await setSearch('resumequeue');
  await waitFor(async () => (await results())[0]?.startsWith('resumeQueue'), 'A symbol added after the first pass was not found', 10000);
  await setSearch('queue');
  await waitFor(async () => (await results()).length >= 3, 'A part of a name did not find its symbols', 10000);
  assert.ok(await click('Classes'), 'The Classes filter can be pressed');
  await waitFor(async () => { const rows = await results(); return rows.length === 1 && rows[0].startsWith('MessageQueue') && rows[0].includes('Class'); }, 'The Classes filter did not narrow the results to the class', 10000);
  await click('All');
  await setSearch('zzzzqq');
  await waitFor(async () => (await text()).includes('No symbol matches'), 'An empty result did not say so', 10000);
  await setSearch('pauseQueue');
  await waitFor(async () => (await results()).length > 0, 'Search did not recover', 10000);
  step('project pane: search finds names in any style, a symbol added later, narrows by kind and says when nothing matches');

  // ---- Opening a result -----------------------------------------------------------------------------
  assert.ok(await evaluate(`(() => { const b = document.querySelector('${pane} ul[aria-label="Matching symbols"] li button'); if (!b) return false; b.click(); return true; })()`), 'A result can be pressed');
  // The file opens as an Editor tab of the same panel, beside the Project tab.
  await waitFor(() => evaluate(`!![...document.querySelectorAll('aside[aria-label="Docked panes"] [role="tablist"][aria-label="Open files"] [role="tab"]')].find(b => (b.title ?? '').endsWith('idx/queue.ts'))`), 'Pressing a result did not open its file', 10000);
  assert.ok(await evaluate(`!document.querySelector('[role="region"][aria-label="Files"]')`), 'No Files page covers the app');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close viewer"]').click(); true`);
  await waitFor(() => evaluate(`!document.querySelector('aside[aria-label="Docked panes"] section[aria-label="File"]') && !!document.querySelector('${pane}')`), 'Closing the editor tab left the Project tab in place');
  step('project pane: pressing a result opens its file');

  // ---- Narrow ---------------------------------------------------------------------------------------
  const overflow = await evaluate(`(() => { const body = document.querySelector('${pane} div.overflow-y-auto'); const before = body.style.width; body.style.width = '260px'; const result = { scroll: body.scrollWidth, client: body.clientWidth }; body.style.width = before; return result; })()`);
  assert.ok(overflow.scroll <= overflow.client + 1, `Nothing in the pane may run past its edge at a narrow width: ${JSON.stringify(overflow)}`);
  step('project pane: nothing runs past the edge at a narrow width');

  // ---- Pause, delete, resume ---------------------------------------------------------------------------
  await evaluate(`document.querySelector('${pane} button[role="switch"][aria-label="Use indexing for this project"]').click(); true`);
  await waitFor(async () => (await text()).includes('Paused'), 'Turning the project switch off did not show Paused', 10000);
  assert.ok(await evaluate(`document.querySelector('${pane} input[type="search"]').disabled`), 'Search is off while indexing is paused');
  await evaluate(`document.querySelector('${pane} button[role="switch"][aria-label="Use indexing for this project"]').click(); true`);
  await waitFor(async () => (await state()) === 'ready', 'Turning the project switch on did not bring the index back', 60000);
  assert.ok(await click('Delete index'), 'Delete index can be pressed');
  await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"]')?.textContent.includes("Delete this project's index?")`), 'Deleting did not ask first');
  await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === 'Keep it').click(); true`);
  await sleep(300);
  assert.equal(await state(), 'ready', 'Keeping the index changes nothing');
  assert.ok(await click('Delete index'));
  await waitFor(() => evaluate(`!!document.querySelector('[role="dialog"]')`), 'The confirmation did not open again');
  await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === 'Delete index').click(); true`);
  await waitFor(async () => (await text()).includes('Paused'), 'Confirming did not delete and pause the index', 15000);
  await evaluate(`document.querySelector('${pane} button[role="switch"][aria-label="Use indexing for this project"]').click(); true`);
  await waitFor(async () => (await state()) === 'ready', 'The index did not rebuild after being deleted', 60000);
  step('project pane: pausing, resuming, and deleting only after a confirmation, then rebuilding');

  await evaluate(`window.__stop?.(); true`);
  await savePreference(false);
  await waitFor(async () => (await text()).includes('Off in Settings'), 'Turning indexing off in Settings did not reach the open pane', 15000);
  step('project pane: turning indexing off in Settings reaches the open pane');
  await evaluate(`document.querySelector('aside[aria-label="Docked panes"] button[aria-label="Close project pane"]')?.click(); true`);
}
