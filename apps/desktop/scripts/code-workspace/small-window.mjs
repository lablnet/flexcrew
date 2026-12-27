import assert from 'node:assert/strict';
import { formatTextFit } from '../lib/textFitProbe.mjs';

/** The window and page zoom of each check. Zooming in leaves the page fewer CSS pixels than the window's own minimum (900×600). */
const SIZES = [
  { name: 'zoomed', width: 1139, height: 718, zoom: 1.2 ** 2.5 },
  { name: 'smallest', width: 900, height: 600, zoom: 1 },
];
/** `FLEXCREW_TEST_WINDOW=zoomed` checks one size only, so the two can run at the same time. */
const CHOSEN = SIZES.filter(size => !process.env.FLEXCREW_TEST_WINDOW || size.name === process.env.FLEXCREW_TEST_WINDOW);
const RAIL_PAGES = ['Design', 'Diagram', 'DataHub', 'Finance', 'Projects', 'Scheduled'];

/**
 * The `small-window` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function smallWindow(t) {
  const { S, api, evaluate, shot, sleep, step, textFit, waitFor } = t;
  // ---- A small or zoomed-in window: denser sizes, a composer in two rows at most, the chat in the middle, the title readable ----
  assert.ok(CHOSEN.length, `FLEXCREW_TEST_WINDOW must be one of: ${SIZES.map(size => size.name).join(', ')}`);
  const problems = [];
  const expect = (ok, message) => { if (!ok) problems.push(message); };
  const clickLabel = label => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(`button[aria-label="${label}"]`)}); if (!b) return false; b.click(); return true; })()`);
  const listOpen = () => evaluate(`!!document.querySelector('[data-chat-list-header]')`);
  const showList = async open => {
    if ((await listOpen()) !== open) await clickLabel(open ? 'Show chats' : 'Hide chats');
    await waitFor(async () => (await listOpen()) === open, `The chat list did not ${open ? 'open' : 'close'}`);
  };
  const page = () => evaluate(`(() => {
    const seen = el => !!el && el.getClientRects().length > 0;
    const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; };
    const composer = Array.from(document.querySelectorAll('[data-composer]')).find(seen);
    const header = document.querySelector('header.chat-header');
    const title = header?.querySelector('button[title="Click to rename"]');
    const panel = header?.parentElement;
    const start = Array.from(document.querySelectorAll('[data-chat-start]')).find(seen);
    const scroller = start?.parentElement;
    return {
      win: { w: innerWidth, h: innerHeight }, root: parseFloat(getComputedStyle(document.documentElement).fontSize),
      overflow: { x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight },
      title: title ? { shown: title.clientWidth, needs: title.scrollWidth } : null,
      startTop: scroller ? scroller.scrollTop : 0,
      startScrolls: scroller ? scroller.scrollHeight - scroller.clientHeight : 0,
      composer: composer ? { ...box(composer), inside: Array.from(composer.querySelectorAll('button')).filter(seen).every(b => { const r = b.getBoundingClientRect(), c = composer.getBoundingClientRect(); return r.left >= c.left && r.right <= c.right; }),
        rows: Array.from(composer.querySelectorAll('[data-composer-controls] button')).filter(seen).map(b => { const r = b.getBoundingClientRect(); return (r.top + r.bottom) / 2; }).sort((a, b) => a - b).filter((y, i, all) => i === 0 || y - all[i - 1] > 8).length } : null,
      surface: panel ? box(document.querySelector('.bg-surface-canvas')) : null,
    };
  })()`);
  const check = async (screen, { chat = false, covered = false } = {}) => {
    await sleep(200);
    const findings = covered ? [] : await textFit();
    if (findings.length) problems.push(formatTextFit(screen, findings));
    const p = await page();
    expect(p.overflow.x <= 1 && p.overflow.y <= 1, `${screen}: the page scrolls ${JSON.stringify(p.overflow)}`);
    expect(p.startTop === 0, `${screen}: the start screen opens at its top, not scrolled down ${p.startTop}px`);
    if (chat) {
      assert.ok(p.composer && p.surface, `${screen}: the chat is not on screen`);
      const at = `${screen}: ${JSON.stringify(p)}`;
      expect(p.composer?.inside && p.composer.rows <= 2, `The composer's controls take two rows at most and stay inside it. ${at}`);
      expect(p.startScrolls <= 1, `The start screen fits without scrolling. ${at}`);
      expect(!p.title || p.title.needs <= p.title.shown + 1, `The chat title is cut although there is room. ${at}`);
      expect(Math.abs((p.composer.left - p.surface.left) - (p.surface.right - p.composer.right)) <= 2, `The composer sits in the middle of the chat. ${at}`);
    }
    await shot(`small-window-${screen}`);
    return p;
  };
  const original = S.win.getSize();
  const zoom = S.win.webContents.getZoomFactor();
  try {
    for (const { name, width, height, zoom: factor } of CHOSEN) {
      S.win.setSize(width, height);
      S.win.webContents.setZoomFactor(factor);
      await sleep(400);
      for (const mode of ['chat', 'build', 'cowork']) {
        await api('newSession', mode, { keepWorkspace: true });
        await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode && (await page()).composer, `${mode} mode did not open`);
        for (const open of [false, true]) {
          await showList(open);
          const p = await check(`${name}-${mode}${open ? '-list' : ''}`, { chat: true });
          expect(name === 'zoomed' ? p.root < 15 : p.root === 16, `${name}: the default text size follows the room there is (root ${p.root}px)`);
        }
      }
      for (const label of RAIL_PAGES) {
        await clickLabel(label);
        await sleep(300);
        await check(`${name}-${label.toLowerCase()}`);
        // A page of two panes has no room for the list here: it opens over the page and leaves again.
        if (name === 'zoomed' && label === 'Design') {
          const paneWidth = () => evaluate(`document.querySelector('.bg-surface-canvas')?.getBoundingClientRect().width`);
          const before = await paneWidth();
          await showList(true);
          expect(Math.abs((await paneWidth()) - before) <= 1, `${name}: the chat list opens over the Design page, it does not squeeze it`);
          await check(`${name}-design-list`, { covered: true });
          await evaluate(`document.querySelector('.bg-surface-canvas').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
          await sleep(200);
          expect(!(await listOpen()), `${name}: a click on the page closes the chat list over it`);
        }
      }
      await clickLabel('Settings');
      await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not open');
      const buttons = `Array.from(document.querySelectorAll('nav[aria-label="Settings sections"] button:not([aria-label="Back to app"])'))`;
      for (const section of await evaluate(`${buttons}.map(b => b.textContent.trim())`)) {
        await evaluate(`${buttons}.find(b => b.textContent.trim() === ${JSON.stringify(section)})?.click()`);
        await check(`${name}-settings-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
      }
      await clickLabel('Back to app');
      await waitFor(() => evaluate(`!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not close');
      await clickLabel('Chats');
    }
  } finally {
    S.win.webContents.setZoomFactor(zoom);
    S.win.setSize(original[0], original[1]);
    await api('setMode', 'build').catch(() => {});
    await showList(true).catch(() => {});
  }
  assert.equal(problems.length, 0, `The small window has problems:\n${problems.join('\n')}`);
  step(`small window (${CHOSEN.map(size => size.name).join(', ')}): every page fits, the composer keeps to two rows in the middle of the chat, the title is readable and the default text size gets denser`);
}
