import { formatTextFit } from '../lib/textFitProbe.mjs';
import assert from 'node:assert/strict';

/**
 * The `accessibility` group of the Code workspace real-app test (`../test-code-workspace.mjs`).
 * Settings → Accessibility in the built app: each choice reaches the page (font, size, spacing,
 * contrast, motion, focus), text still fits with the largest combination, and a finished reply is
 * announced to screen readers. It puts every choice back, so later groups see the defaults.
 * `t` carries the harness helpers; `S` is the state groups share.
 */
export default async function accessibility(t) {
  const { S, evaluate, idle, shot, sleep, step, textFit, waitFor } = t;
  const nav = `document.querySelector('nav[aria-label="Settings sections"]')`;
  const clickText = (scope, text) => evaluate(`(() => { const b = Array.from(${scope}.querySelectorAll('button')).find(e => e.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) return false; b.click(); return true; })()`);
  const page = `document.querySelector('main') ?? document.body`;
  const group = label => `document.querySelector('[role="radiogroup"][aria-label=${JSON.stringify(label)}]')`;
  const pick = async (label, option) => assert.ok(await clickText(group(label), option), `No "${option}" in ${label}`);
  const switchOf = label => `document.querySelector('button[role="switch"][aria-label=${JSON.stringify(label)}]')`;
  // Clicks a switch and waits for React to draw its new state, which it then returns.
  const toggle = async label => {
    const before = await evaluate(`${switchOf(label)}.getAttribute('aria-checked')`);
    await evaluate(`${switchOf(label)}.click(); true`);
    await waitFor(() => evaluate(`${switchOf(label)}.getAttribute('aria-checked') !== ${JSON.stringify(before)}`), `${label} did not change`);
    return evaluate(`${switchOf(label)}.getAttribute('aria-checked')`);
  };
  const html = name => evaluate(`document.documentElement.getAttribute(${JSON.stringify(name)})`);
  const original = S.win.getSize();

  // ---- Open Settings → Accessibility -----------------------------------------------------------
  assert.ok(await evaluate(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); if (!b) return false; b.click(); return true; })()`), 'The rail has no Settings button');
  await waitFor(() => evaluate(`!!${nav}`), 'Settings did not open');
  assert.ok(await clickText(nav, 'Accessibility'), 'Settings has no Accessibility section');
  await waitFor(() => evaluate(`!!document.querySelector('[role="radiogroup"][aria-label="Font"]')`), 'The Accessibility page did not open');
  const subtleBefore = await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--c-subtle').trim()`);

  try {
    // ---- Each choice reaches the page --------------------------------------------------------
    await pick('Font', 'OpenDyslexic');
    assert.equal(await html('data-font'), 'opendyslexic');
    assert.match(await evaluate(`getComputedStyle(document.body).fontFamily`), /OpenDyslexic/);
    // The bundled font file loads under the built page's Content-Security-Policy.
    await waitFor(() => evaluate(`document.fonts.load('16px OpenDyslexic').then(f => f.length > 0)`), 'OpenDyslexic did not load');
    await pick('Font', 'Atkinson Hyperlegible');
    await waitFor(() => evaluate(`document.fonts.load('16px "Atkinson Hyperlegible Next"').then(f => f.length > 0)`), 'Atkinson Hyperlegible Next did not load');

    await pick('Text size', 'Larger');
    await waitFor(() => evaluate(`getComputedStyle(document.documentElement).fontSize === '20px'`), 'Larger text did not apply');
    assert.equal(await toggle('Wider text spacing'), 'true');
    assert.equal(await html('data-text-spacing'), 'wide');
    assert.equal(await toggle('Underline links'), 'true');
    assert.equal(await html('data-underline-links'), 'true');

    await pick('Increase contrast', 'On');
    await waitFor(async () => (await html('data-contrast')) === 'more', 'More contrast did not apply');
    assert.notEqual(await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--c-subtle').trim()`), subtleBefore, 'More contrast did not change the secondary text colour');

    await pick('Reduce motion', 'On');
    await waitFor(async () => (await html('data-reduce-motion')) === 'true', 'Reduce motion did not apply');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('button[role="switch"]')).transitionDuration`), '1e-05s', 'Reduce motion did not stop transitions');
    await pick('Reduce motion', 'Off');
    await waitFor(async () => (await html('data-reduce-motion')) === 'false', 'Reduce motion did not turn off');

    assert.equal(await toggle('Always show the focus outline'), 'true');
    await evaluate(`document.querySelector('button[role="switch"][aria-label="Underline links"]').focus(); true`);
    // 3px, which display scaling rounds to whole device pixels (2.4px at 125%); the keyboard-only default is 2px.
    const outline = await evaluate(`(() => { const s = getComputedStyle(document.activeElement); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; })()`);
    assert.equal(outline.style, 'solid', 'A focused control after a click has no outline');
    assert.ok(outline.width > 2, `The focus outline is not thicker than the default: ${outline.width}px`);

    // Choices are kept: a reload shows the same page.
    await evaluate('location.reload()');
    await waitFor(() => evaluate(`document.readyState === 'complete' && document.documentElement.getAttribute('data-font') === 'atkinson'`), 'The font choice was not kept after a reload');
    assert.equal(await html('data-contrast'), 'more');
    step('accessibility: font, text size, spacing, links, contrast, motion and focus apply at once and are kept');

    // ---- The largest combination still fits ---------------------------------------------------
    const problems = [];
    for (const [width, height] of [[900, 600], [1280, 820]]) {
      S.win.setSize(width, height);
      await sleep(400);
      if (!(await evaluate(`!!${nav}`))) {
        assert.ok(await evaluate(`(() => { const b = document.querySelector('button[aria-label="Settings"]'); b?.click(); return !!b; })()`));
        await waitFor(() => evaluate(`!!${nav}`), 'Settings did not open again');
        await clickText(nav, 'Accessibility');
      }
      await sleep(300);
      const findings = await textFit();
      if (findings.length) problems.push(formatTextFit(`${width}x${height}-accessibility-page`, findings));
      await shot(`accessibility-${width}x${height}`);
    }
    assert.equal(problems.length, 0, problems.join('\n\n'));
    step('accessibility: the Accessibility page fits at 900x600 and 1280x820 with the largest text, Atkinson and wide spacing');

    // ---- A finished reply is announced -------------------------------------------------------
    await evaluate(`document.querySelector('nav[aria-label="Settings sections"] button[aria-label="Back to app"]').click()`);
    await waitFor(() => evaluate(`!${nav}`), 'Settings did not close');
    S.script = ['Announced reply.'];
    await evaluate(`window.agentApi.sendMessage('Say something short.')`);
    await waitFor(() => evaluate(`document.querySelector('[role="status"][aria-live="polite"]')?.textContent === 'FlexCrew finished replying.'`), 'The finished reply was not announced', 20000);
    await idle();
    const chatFindings = await textFit();
    assert.equal(chatFindings.length, 0, formatTextFit('chat-larger-text', chatFindings));
    await shot('accessibility-chat-larger-text');
    step('accessibility: a finished reply is announced to screen readers, and the chat fits with the largest text');
  } finally {
    // Put everything back for the groups that follow.
    S.win.setSize(...original);
    await evaluate(`(() => { localStorage.removeItem('flexcrew.accessibility.v1'); const d = JSON.parse(localStorage.getItem('flexcrew.display.v1') || '{}'); d.interfaceSize = 'default'; localStorage.setItem('flexcrew.display.v1', JSON.stringify(d)); location.reload(); return true; })()`).catch(() => {});
    await waitFor(() => evaluate(`document.readyState === 'complete' && document.documentElement.getAttribute('data-font') === 'default' && getComputedStyle(document.documentElement).fontSize === '16px'`), 'The accessibility choices were not put back');
    await waitFor(() => evaluate('window.agentApi.getState().then(s => !!s)'), 'The app did not come back after the reset');
  }
}
