import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The `side-panel` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 * The panel beside a Code chat: closed by default, it lists what to open; everything opens as a tab in it.
 */
export default async function sidePanel(t) {
  const { S, evaluate, project, shot, step, waitFor } = t;
  writeFileSync(join(project, 'side-panel-note.txt'), 'hello from the side panel\n');
  await t.showCodeChat(S.codeChat);
  const panel = 'aside[aria-label="Docked panes"]';
  const tabTitles = () => evaluate(`[...document.querySelectorAll('${panel} .dv-tab')].map(tab => tab.textContent.trim())`);
  const press = label => evaluate(`(() => { const b = [...document.querySelectorAll('${panel} button, ${panel} [role="menuitem"]')].find(b => b.textContent.trim().startsWith(${JSON.stringify(label)})); if (!b) return false; b.click(); return true; })()`);

  // ---- Closed by default; the header button opens it with a list of what to open ---------------------------
  const present = () => evaluate(`!!document.querySelector('${panel}') && getComputedStyle(document.querySelector('${panel}')).visibility !== 'hidden'`);
  if (await present()) await evaluate(`document.querySelector('${panel} button[aria-label="Close side panel"]').click(); true`);
  assert.equal(await present(), false, 'The panel is closed until it is opened');
  await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Side panel closed"] button[aria-label="Open side panel"]')`), 'A closed panel leaves one button at the edge to open it');
  await evaluate(`document.querySelector('button[aria-label="Open side panel"]').click(); true`);
  await waitFor(() => evaluate(`!!document.querySelector('${panel} [role="region"][aria-label="Open something"]')`), 'The empty panel did not list what can be opened');
  const listed = await evaluate(`document.querySelector('${panel} [role="region"][aria-label="Open something"]').textContent`);
  for (const name of ['Files', 'Plan', 'Context', 'Changes', 'Browser', 'Terminal', 'Side chat', 'Project index']) assert.ok(listed.includes(name), `The list offers ${name}: ${listed.slice(0, 200)}`);
  assert.ok(!listed.includes('Schedule'), 'A Code chat is not offered the Cowork schedule');
  await shot('side-panel');
  step('side panel: closed by default; opened, it lists what can be opened');

  // ---- Choosing an item opens it as a tab; a file opens as another tab ------------------------------
  assert.ok(await press('Files'), 'The Files row can be pressed');
  await waitFor(() => evaluate(`!!document.querySelector('${panel} [role="tree"] button[title="Open side-panel-note.txt"]')`), 'The Files tab did not list the project file');
  await evaluate(`document.querySelector('${panel} [role="tree"] button[title="Open side-panel-note.txt"]').click(); true`);
  await waitFor(() => evaluate(`!!document.querySelector('${panel} .monaco-editor')`), 'Clicking a file did not open the editor in the panel');
  assert.ok(await evaluate(`!document.querySelector('[role="region"][aria-label="Files"]')`), 'No Files page covers the app');
  const tabs = await tabTitles();
  assert.ok(tabs.includes('Files') && tabs.includes('Editor'), `Both are tabs of the one panel: ${JSON.stringify(tabs)}`);
  await shot('side-panel-file');
  step('side panel: Files opens as a tab and a file opens as another tab beside it');

  // ---- The + menu adds more, and Side chat and the project index are tabs of the same panel -----------
  await evaluate(`document.querySelector('${panel} button[aria-label="Open something in this panel"]').click(); true`);
  await waitFor(() => evaluate(`!!document.querySelector('${panel} [role="menu"]')`), 'The + button did not open its menu');
  assert.ok(await press('Plan'), 'Plan can be chosen from the menu');
  await waitFor(async () => (await tabTitles()).includes('Plan'), 'Plan did not open as a tab');
  await evaluate(`document.querySelector('${panel} button[aria-label="Open something in this panel"]').click(); true`);
  assert.ok(await press('Side chat'), 'Side chat can be chosen from the menu');
  await waitFor(() => evaluate(`!!document.querySelector('${panel} #side-chat-panel')`), 'Side chat did not open inside the panel');
  assert.ok(await evaluate(`!document.querySelector('aside#side-chat-panel:not(${panel} *)')`), 'Side chat has no column of its own');
  await evaluate(`document.querySelector('${panel} button[aria-label="Open something in this panel"]').click(); true`);
  assert.ok(await press('Project index'), 'The project index can be chosen from the menu');
  await waitFor(() => evaluate(`!!document.querySelector('${panel} section[aria-label="Project"]')`), 'The project index did not open as a tab of the same panel');
  const all = await tabTitles();
  for (const name of ['Files', 'Editor', 'Plan', 'Side chat', 'Project']) assert.ok(all.includes(name), `${name} is a tab: ${JSON.stringify(all)}`);
  step('side panel: the + menu adds tabs; Side chat and the project index open in the same panel');

  // ---- Light theme: the panel, its tabs and its text follow the theme ------------------------------------
  await evaluate(`localStorage.setItem('flexcrew.theme.v1', JSON.stringify({ preference: 'light' })); true`);
  S.win.webContents.reload();
  await waitFor(() => evaluate(`!!document.querySelector('${panel} .dv-tab')`), 'The panel did not come back after switching to the light theme', 30000);
  const luminance = css => { const [r, g, b] = css.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const surfaces = await evaluate(`(() => { const color = el => getComputedStyle(el).backgroundColor; const q = s => document.querySelector(s); return { strip: color(q('${panel} .dv-tabs-and-actions-container')), body: color(q('${panel} .dv-groupview')), activeTab: color(q('${panel} .dv-tab.dv-active-tab')), tabText: getComputedStyle(q('${panel} .dv-tab.dv-active-tab')).color }; })()`);
  for (const [name, value] of Object.entries({ strip: surfaces.strip, body: surfaces.body, activeTab: surfaces.activeTab })) assert.ok(luminance(value) > 0.6, `The panel's ${name} is light in the light theme: ${JSON.stringify(surfaces)}`);
  assert.ok(luminance(surfaces.tabText) < 0.4, `The active tab's text is dark on its light tab: ${JSON.stringify(surfaces)}`);
  await shot('side-panel-light');
  await evaluate(`localStorage.removeItem('flexcrew.theme.v1'); true`);
  S.win.webContents.reload();
  step('side panel: light theme draws a light panel with readable tabs');
}
