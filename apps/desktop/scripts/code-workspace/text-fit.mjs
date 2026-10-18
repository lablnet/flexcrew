import { formatTextFit } from '../lib/textFitProbe.mjs';
import assert from 'node:assert/strict';

/**
 * The `text-fit` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * `t` carries the harness helpers; `S` is the state groups share (chats, folders, the model fixture's script).
 */
export default async function textFit(t) {
  const { S, api, evaluate, openChat, say, shot, sleep, step, textFit, waitFor } = t;
  // ---- Text fits where it is drawn: nothing spills over its neighbours, is cut off without an ellipsis, runs off the window or sits under another panel ----
  const problems = [];
  const check = async screen => {
    await sleep(300);
    const findings = await textFit();
    if (findings.length) problems.push(formatTextFit(screen, findings));
    await shot(`text-fit-${screen}`);
  };
  // The probe itself: text made to spill and text cut without an ellipsis must both be found.
  await evaluate(`(() => { const d = document.createElement('div'); d.id = 'text-fit-check'; d.style.cssText = 'position:fixed;left:10px;top:10px;z-index:99999'; d.innerHTML = '<div style="width:40px;white-space:nowrap">spilling text far too long</div><div style="width:40px;overflow:hidden;white-space:nowrap">clipped text far too long</div>'; document.body.appendChild(d); return true; })()`);
  const selfCheck = await textFit();
  await evaluate(`document.getElementById('text-fit-check')?.remove(); true`);
  assert.ok(selfCheck.some(f => f.kind === 'spills out' && f.text.startsWith('spilling')) && selfCheck.some(f => f.kind === 'cut off' && f.text.startsWith('clipped')), `The text-fit probe missed a planted problem: ${JSON.stringify(selfCheck)}`);
  const clickLabel = label => evaluate(`(() => { const b = document.querySelector(${JSON.stringify(`button[aria-label="${label}"]`)}); if (!b) return false; b.click(); return true; })()`);
  const sectionButtons = `Array.from(document.querySelectorAll('nav[aria-label="Settings sections"] button:not([aria-label="Back to app"])'))`;
  const state = await evaluate('window.agentApi.getState()');
  const chat = state.sessionName;
  const original = S.win.getSize();
  try {
    for (const [width, height] of [[900, 600], [1280, 820], [1440, 900]]) {
      S.win.setSize(width, height);
      await sleep(300);
      const size = `${width}x${height}`;
      for (const mode of ['build', 'cowork', 'chat', 'server']) {
        await api('setMode', mode);
        await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === mode, `${mode} mode did not open`);
        await check(`${size}-${mode}`);
      }
      await api('setMode', 'build');
      await waitFor(async () => (await evaluate('window.agentApi.getState()')).agentMode === 'build', 'Code mode did not open again');
      await openChat(chat);
      const openSideChat = async () => {
        await t.openInPanel('Side chat');
        await waitFor(() => evaluate(`!!document.querySelector('#side-chat-panel')`), 'Side Chat did not open');
      };
      // The panel beside the chat, empty (it lists what to open), then Side Chat as a tab in it.
      if (!(await evaluate(`!!document.querySelector('aside[aria-label="Docked panes"]:not([inert])')`))) await clickLabel('Open side panel');
      await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"] [aria-label="Open something"]')`), 'The panel did not open');
      await check(`${size}-right-sidebar`);
      await openSideChat();
      await check(`${size}-side-chat`);
      await evaluate(`document.querySelector('button[aria-label="Close side chat"]')?.click(); true`);
      // The panel with Plan and Tasks in it (they need no Git), then Side Chat too: the most crowded the window gets.
      // Opening another chat and coming back loads the panel layout (and closes Side Chat, which belongs to one visit).
      await evaluate(`localStorage.setItem(${JSON.stringify(`flexcrew.dock.v1.${chat}`)}, JSON.stringify({ root: { kind: 'group', id: 'g1', panes: ['plan', 'tasks'], active: 'plan' } }))`);
      await api('newSession', 'build', { keepWorkspace: true });
      await openChat(chat);
      await waitFor(() => evaluate(`!!document.querySelector('aside[aria-label="Docked panes"]')`), 'The dock did not open');
      await check(`${size}-dock`);
      // Side Chat is another tab of the same panel, so the panels beside the chat keep their place and what they hold.
      const dockState = () => evaluate(`(() => { const dock = document.querySelector('aside[aria-label="Docked panes"]'); return dock ? { same: dock.dataset.sameDock === '1', shown: getComputedStyle(dock).visibility !== 'hidden' && !dock.inert, sideChat: !!dock.querySelector('#side-chat-panel') } : null; })()`);
      await evaluate(`document.querySelector('aside[aria-label="Docked panes"]').dataset.sameDock = '1'; true`);
      await openSideChat();
      await check(`${size}-side-chat-and-dock`);
      const besideSideChat = await dockState();
      assert.ok(besideSideChat?.same && besideSideChat.shown && besideSideChat.sideChat, `Side Chat at ${size} must open as a tab of the same, visible panel: ${JSON.stringify(besideSideChat)}`);
      await evaluate(`document.querySelector('button[aria-label="Close side chat"]')?.click(); true`);
      await waitFor(async () => { const dock = await dockState(); return !!dock?.same && dock.shown && !dock.sideChat; }, `The panel did not stay unchanged after Side Chat closed at ${size}`);
      await evaluate(`localStorage.removeItem(${JSON.stringify(`flexcrew.dock.v1.${chat}`)}); true`);
      await api('newSession', 'build', { keepWorkspace: true });
      await openChat(chat);
      // Every Settings section.
      assert.ok(await clickLabel('Settings'), 'The rail has no Settings button');
      await waitFor(() => evaluate(`!!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not open');
      const sections = await evaluate(`${sectionButtons}.map(b => b.textContent.trim())`);
      assert.ok(sections.length > 10, `Settings lists its sections: ${JSON.stringify(sections)}`);
      for (const name of sections) {
        await evaluate(`${sectionButtons}.find(b => b.textContent.trim() === ${JSON.stringify(name)})?.click()`);
        await waitFor(() => evaluate(`${sectionButtons}.find(b => b.textContent.trim() === ${JSON.stringify(name)})?.getAttribute('aria-current') === 'page'`), `Settings did not show ${name}`);
        await check(`${size}-settings-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
      }
      await evaluate(`document.querySelector('nav[aria-label="Settings sections"] button[aria-label="Back to app"]').click()`);
      await waitFor(() => evaluate(`!document.querySelector('nav[aria-label="Settings sections"]')`), 'Settings did not close');
    }
  } finally {
    S.win.setSize(original[0], original[1]);
    await evaluate(`localStorage.removeItem(${JSON.stringify(`flexcrew.dock.v1.${chat}`)}); true`).catch(() => {});
    await api('setMode', 'build').catch(() => {});
  }
  if (process.env.FLEXCREW_TEST_TEXT_FIT_REPORT_ONLY) { if (problems.length) say(`text-fit findings:\n${problems.join('\n')}`); }
  else assert.equal(problems.length, 0, `Text does not fit:\n${problems.join('\n')}`);
  step('text fit: Code, Cowork, Chat and Server, the right sidebar, Side Chat, the dock and every Settings section, at 900x600, 1280x820 and 1440x900: no text spills, is cut off, runs off the window or sits under another panel');
}
