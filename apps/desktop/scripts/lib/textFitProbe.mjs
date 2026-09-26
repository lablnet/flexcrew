/**
 * Finds text that does not fit where it is drawn: text that spills past the box it is in and over
 * its neighbours, text cut off by a box that clips it without an ellipsis, and text that runs off
 * the window. Run in the renderer with `executeJavaScript(TEXT_FIT_PROBE)`; it returns findings.
 *
 * Ignored on purpose:
 * - Text inside something meant to scroll (overflow auto or scroll): the user can reach it.
 * - Text that ends in an ellipsis (`text-overflow: ellipsis`): that is a deliberate truncation, so
 *   the full text should be in a `title` or reachable elsewhere.
 * - Editors and terminals (Monaco, xterm), hidden, inert or aria-hidden elements, and labels that
 *   exist only for screen readers (a 1px clipped box, `sr-only`).
 */
export const TEXT_FIT_PROBE = `(() => {
  const SLACK = 2;
  const skip = el => !!el.closest('.monaco-editor, .xterm, [aria-hidden="true"], [hidden], [inert], svg, canvas, [data-text-fit="ignore"]');
  const describe = el => {
    const parts = [];
    for (let node = el; node && node !== document.body && parts.length < 4; node = node.parentElement) {
      const label = node.getAttribute('aria-label') || node.getAttribute('data-testid') || node.id;
      parts.unshift(label ? node.tagName.toLowerCase() + '[' + label.slice(0, 40) + ']' : node.tagName.toLowerCase());
    }
    return parts.join(' > ');
  };
  const findings = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.textContent.trim().length > 1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || seen.has(el) || skip(el) || !el.getClientRects().length) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden') continue;
    // Toolbars that appear on hover are hidden by an ancestor's opacity until then.
    let transparent = false;
    for (let a = el; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).opacity === '0') { transparent = true; break; }
    if (transparent) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    if (text.width === 0 || text.height === 0) continue;
    let problem = null;
    let clipped = false;
    // The nearest box that either scrolls (fine) or clips (cut text unless it ends in an ellipsis).
    for (let box = el; box && box !== document.documentElement; box = box.parentElement) {
      const s = getComputedStyle(box);
      const scrolls = /(auto|scroll)/.test(s.overflowX + ' ' + s.overflowY);
      if (scrolls) break;
      const clips = /(hidden|clip)/.test(s.overflowX + ' ' + s.overflowY);
      const r = box.getBoundingClientRect();
      if (clips) {
        // A 1px clipped box is a label for screen readers only (sr-only), hidden on purpose.
        if (r.width <= 2 || r.height <= 2) break;
        const cutX = text.right > r.right + SLACK || text.left < r.left - SLACK;
        const cutY = text.bottom > r.bottom + SLACK || text.top < r.top - SLACK;
        let ellipsis = false;
        for (let e = el; e; e = e.parentElement) { if (getComputedStyle(e).textOverflow === 'ellipsis') { ellipsis = true; break; } if (e === box) break; }
        const clamped = !!el.closest('[class*="line-clamp"]');
        clipped = true;
        if ((cutX && !ellipsis) || (cutY && !clamped && !ellipsis)) problem = { kind: 'cut off', by: Math.round(Math.max(text.right - r.right, r.left - text.left, text.bottom - r.bottom, r.top - text.top)) };
        break;
      }
      // Visible overflow past any block around it (up to the first box that scrolls or clips) spills over its neighbours.
      if (s.display !== 'inline' && s.display !== 'contents') {
        if (text.right > r.right + SLACK && box.clientWidth > 0) { problem = { kind: 'spills out', by: Math.round(text.right - r.right) }; break; }
        // A box only ends above its text when its height is fixed: the text runs into whatever is below.
        if (text.bottom > r.bottom + SLACK && box.clientHeight > 0) { problem = { kind: 'spills below', by: Math.round(text.bottom - r.bottom) }; break; }
      }
    }
    if (!problem && !clipped && (text.right > innerWidth + SLACK || text.left < -SLACK)) problem = { kind: 'off screen', by: Math.round(Math.max(text.right - innerWidth, -text.left)) };
    if (problem) {
      seen.add(el);
      findings.push({ ...problem, where: describe(el), text: node.textContent.trim().slice(0, 60) });
    }
  }
  return findings;
})()`;

/** One line per finding, for a test failure or a report. */
export function formatTextFit(screen, findings) {
  return findings.map(f => `  ${screen}: ${f.kind} by ${f.by}px, "${f.text}" at ${f.where}`).join('\n');
}
