import assert from 'node:assert/strict';

/**
 * The `layout` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function layout(t) {
  const { S, api, evaluate, shot, sleep, step, waitFor } = t;
  // ---- Window layout: the shell, the chat and the terminal each keep their own place ---------------
  const geometry = () => evaluate(`(() => {
      const box = element => { if (!element) return null; const r = element.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
      const withText = text => Array.from(document.querySelectorAll('button, h1, h2, span')).find(el => el.textContent.trim() === text);
      return { win: { w: innerWidth, h: innerHeight }, overflowY: document.documentElement.scrollHeight - innerHeight, overflowX: document.documentElement.scrollWidth - innerWidth,
        sideChat: box(document.querySelector('header.chat-header')), terminal: box(document.querySelector('section[aria-label="Terminal"]')) };
    })()`);
  // A brand-new, empty Code chat: its composer sits in the middle of the page.
  await api('newSession', 'build', { keepWorkspace: true });
  await waitFor(async () => (await evaluate('window.agentApi.getState()')).messages.length === 0, 'The new chat was not empty');
  let g = await geometry();
  assert.ok(g.overflowY <= 1 && g.overflowX <= 1, `The page must not scroll: ${JSON.stringify(g)}`);
  assert.ok(g.sideChat && g.sideChat.top >= 0 && g.sideChat.top < 90, `The chat header must stay at the top of the window: ${JSON.stringify(g.sideChat)}`);
  // Opening the terminal from the button under the composer.
  assert.equal(await evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim().startsWith('Terminal')); if (!b) return false; b.click(); return true; })()`), true, 'The empty chat must offer a terminal');
  await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"] .xterm-rows')`), 'The terminal did not open');
  await waitFor(() => evaluate(`document.querySelector('section[aria-label="Terminal"] .xterm-rows')?.textContent.trim().length > 3`), 'The shell prompt did not appear');
  await sleep(500);
  g = await geometry();
  assert.ok(g.overflowY <= 1 && g.overflowX <= 1, `Opening the terminal must not make the page scroll: ${JSON.stringify(g)}`);
  assert.ok(g.sideChat.top >= 0 && g.sideChat.top < 90, `The chat header must stay at the top with the terminal open: ${JSON.stringify(g.sideChat)}`);
  assert.ok(g.terminal.bottom >= g.win.h - 40, `The terminal sits at the bottom of the window, not in the middle: ${JSON.stringify(g.terminal)} in ${g.win.h}px`);
  assert.ok(g.terminal.height < g.win.h / 2, `The terminal is a strip, not half the window: ${JSON.stringify(g.terminal)}`);
  // The prompt is drawn in a monospace grid: about 7 px a character at 12 px, not spread across the row.
  const cell = await evaluate(`(() => { const row = Array.from(document.querySelectorAll('section[aria-label="Terminal"] .xterm-rows > div')).find(r => r.textContent.trim().length > 8); if (!row) return null; const text = row.textContent.replace(/\\s+$/, ''); const range = document.createRange(); range.selectNodeContents(row); return range.getBoundingClientRect().width / Math.max(row.textContent.length, 1); })()`);
  assert.ok(cell !== null && cell > 4 && cell < 11, `Terminal characters must be monospace-sized (got ${cell}px per cell)`);
  // A terminal is a character grid: even with the "system" (proportional) code font chosen in Settings it
  // must be drawn in a fixed-width font, or letters spread across the row.
  const fonts = async () => evaluate(`(() => { const view = document.querySelector('section[aria-label="Terminal"] [data-terminal-tab]'); const grid = view.querySelector('.xterm-rows'); return { view: getComputedStyle(view).fontFamily, grid: getComputedStyle(grid).fontFamily }; })()`);
  for (const codeFont of ['mono', 'system']) {
    await evaluate(`(() => { localStorage.setItem('flexcrew.display.v1', JSON.stringify({ interfaceSize: 'default', codeFont: ${JSON.stringify(codeFont)}, codeSize: 12 })); return true; })()`);
    S.win.webContents.reload();
    await waitFor(async () => !!(await evaluate('window.agentApi?.getState()').catch(() => null)), 'The window did not come back after a reload', 20000);
    await sleep(500);
    await evaluate(`(() => { const b = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim().startsWith('Terminal')); b?.click(); return true; })()`);
    await waitFor(() => evaluate(`!!document.querySelector('section[aria-label="Terminal"] .xterm-rows')`), 'The terminal did not open');
    const used = await fonts();
    assert.ok(/monospace/.test(used.view) && !/sans-serif/.test(used.view), `The terminal must use a monospace font with code font "${codeFont}" (got ${used.view})`);
    assert.ok(/monospace/.test(used.grid), `The terminal grid must use a monospace font with code font "${codeFont}" (got ${used.grid})`);
    await sleep(400);
    await shot(`layout-terminal-${codeFont}-font`);
  }
  await evaluate(`(() => { localStorage.removeItem('flexcrew.display.v1'); return true; })()`);
  await shot('layout-empty-code-terminal');
  // Chat and Design keep the same shell: nothing scrolls, the header stays, the content fills the window.
  for (const mode of ['chat', 'design']) {
    await api('setMode', mode);
    await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode, `${mode} mode did not open`);
    await sleep(300);
    g = await geometry();
    assert.ok(g.overflowY <= 1 && g.overflowX <= 1, `${mode} mode must not scroll the page: ${JSON.stringify(g)}`);
    await shot(`layout-${mode}`);
  }
  // The rail shrinks its buttons in a short window: every one, down to Settings at the bottom, stays in view and apart.
  const original = S.win.getSize();
  const zoom = S.win.webContents.getZoomFactor();
  const rail = () => evaluate(`(() => ({ h: innerHeight, buttons: Array.from(document.querySelectorAll('aside[aria-label="Workspaces"] button')).map(b => { const r = b.getBoundingClientRect(); return { label: b.getAttribute('aria-label'), top: r.top, bottom: r.bottom, height: r.height }; }) }))()`);
  try {
    for (const [height, factor] of [[820, 1], [600, 1], [600, 1.2], [600, 1.44]]) {
      S.win.setSize(900, height);
      S.win.webContents.setZoomFactor(factor);
      await sleep(400);
      const { h, buttons } = await rail();
      const at = `at ${height}px, zoom ${factor}: ${JSON.stringify({ h, buttons })}`;
      assert.equal(buttons.at(-1)?.label, 'Settings', `Settings is the last rail button ${at}`);
      assert.ok(buttons.at(-1).bottom <= h, `Settings must stay inside the window ${at}`);
      assert.ok(buttons.every((b, i) => b.height >= 20 && (i === 0 || b.top >= buttons[i - 1].bottom)), `Rail buttons must not overlap or vanish ${at}`);
      if (height === 820) assert.ok(buttons.every(b => Math.abs(b.height - 40) < 1), `Rail buttons keep their full size when there is room ${at}`);
      await shot(`layout-rail-${height}-${factor}`);
    }
  } finally {
    S.win.webContents.setZoomFactor(zoom);
    S.win.setSize(original[0], original[1]);
  }
  await api('setMode', 'build');
  step('layout: an empty Code chat keeps its header on top and the terminal at the bottom in a monospace grid; Chat and Design do not scroll the page; the rail keeps Settings in view in a short or zoomed window');
}
