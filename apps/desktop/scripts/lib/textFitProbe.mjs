/**
 * Finds text that does not fit where it is drawn. Run in the renderer with
 * `executeJavaScript(TEXT_FIT_PROBE)`; it returns findings of these kinds:
 *
 * - `spills out` / `spills below`: text past the box it is in, over its neighbours.
 * - `cut off`: text hidden by a box that clips it (at any level up to the nearest box that scrolls
 *   on that axis) without an ellipsis.
 * - `off screen`: the visible part of the text runs past the window.
 * - `covered`: another panel is painted over the text.
 *
 * Ignored on purpose:
 * - Text inside something that scrolls on the same axis: the user can reach it.
 * - Deliberate truncation: `text-overflow: ellipsis` (the full text belongs in a `title`), and
 *   `line-clamp` vertically.
 * - `covered` for text the pointer passes through (`pointer-events: none`): a hit test cannot see it.
 * - Editors and terminals (Monaco, xterm); hidden, inert, transparent or aria-hidden elements, and
 *   the content of a closed <details>;
 *   labels only for screen readers (a 1-2px clipped box, `sr-only`); popovers, tooltips, menus,
 *   dialogs and status popups drawn over the page on purpose.
 */
export const TEXT_FIT_PROBE = `(() => {
  const SLACK = 2;
  const styles = new Map();
  const style = el => { let s = styles.get(el); if (!s) { s = getComputedStyle(el); styles.set(el, s); } return s; };
  // Content of a closed <details> is laid out but not shown; its <summary> is.
  const collapsed = el => { const d = el.closest('details:not([open])'); return !!d && !el.closest('summary'); };
  const skip = el => collapsed(el) || !!el.closest('.monaco-editor, .xterm, [aria-hidden="true"], [hidden], [inert], svg, canvas, [data-text-fit="ignore"]');
  const OVERLAY = '[role="status"], [role="tooltip"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]';
  const describe = el => {
    const parts = [];
    for (let node = el; node && node !== document.body && parts.length < 4; node = node.parentElement) {
      const label = node.getAttribute('aria-label') || node.getAttribute('data-testid') || node.id;
      parts.unshift(label ? node.tagName.toLowerCase() + '[' + label.slice(0, 40) + ']' : node.tagName.toLowerCase());
    }
    return parts.join(' > ');
  };
  const transparent = el => { for (let a = el; a && a !== document.body; a = a.parentElement) if (style(a).opacity === '0') return true; return false; };
  const ellipsisBetween = (el, box) => { for (let e = el; e; e = e.parentElement) { if (style(e).textOverflow === 'ellipsis') return true; if (e === box) return false; } return false; };

  const findings = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.textContent.trim().length > 1 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || seen.has(el) || skip(el) || !el.getClientRects().length) continue;
    if (style(el).visibility === 'hidden' || transparent(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    if (text.width === 0 || text.height === 0) continue;

    let problem = null;
    let hidden = false;
    // What of the text is actually visible, after every box that clips it.
    const visible = { left: text.left, right: text.right, top: text.top, bottom: text.bottom };
    let scroller = null;
    for (const axis of ['x', 'y']) {
      const lo = axis === 'x' ? 'left' : 'top';
      const hi = axis === 'x' ? 'right' : 'bottom';
      let spillChecked = false;
      for (let box = el; box && box !== document.documentElement; box = box.parentElement) {
        const s = style(box);
        const overflow = axis === 'x' ? s.overflowX : s.overflowY;
        const r = box.getBoundingClientRect();
        if (overflow === 'auto' || overflow === 'scroll') { if (!scroller) scroller = box; break; }
        if (overflow === 'hidden' || overflow === 'clip') {
          // A 1-2px clipped box is a label for screen readers only (sr-only), hidden on purpose.
          if (r.width <= 2 || r.height <= 2) { hidden = true; break; }
          const cut = text[hi] > r[hi] + SLACK || text[lo] < r[lo] - SLACK;
          const deliberate = axis === 'x' ? ellipsisBetween(el, box) : (!!el.closest('[class*="line-clamp"]') || ellipsisBetween(el, box));
          if (cut && !deliberate && !problem) problem = { kind: 'cut off', by: Math.round(Math.max(text[hi] - r[hi], r[lo] - text[lo])) };
          visible[lo] = Math.max(visible[lo], r[lo]);
          visible[hi] = Math.min(visible[hi], r[hi]);
          spillChecked = true;
          continue;
        }
        // Visible overflow past a block around it (up to the first box that clips) spills over its neighbours.
        if (!spillChecked && s.display !== 'inline' && s.display !== 'contents') {
          const size = axis === 'x' ? box.clientWidth : box.clientHeight;
          if (text[hi] > r[hi] + SLACK && size > 0 && !problem) problem = { kind: axis === 'x' ? 'spills out' : 'spills below', by: Math.round(text[hi] - r[hi]) };
          // A popover or tooltip is placed outside its parent on purpose.
          if (s.position === 'absolute' || s.position === 'fixed') spillChecked = true;
        }
      }
      if (hidden) break;
    }
    if (hidden) continue;
    const shows = visible.right > visible.left && visible.bottom > visible.top;
    if (!problem && shows && (visible.right > innerWidth + SLACK || visible.left < -SLACK)) {
      problem = { kind: 'off screen', by: Math.round(Math.max(visible.right - innerWidth, -visible.left)) };
    }
    if (!problem && shows && style(el).pointerEvents !== 'none') {
      // Covered by another panel: the topmost element at the middle of the visible text is not this text's own.
      const x = (visible.left + visible.right) / 2;
      const y = (visible.top + visible.bottom) / 2;
      const area = scroller ? scroller.getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      if (x > area.left && x < area.right && y > area.top && y < area.bottom && x < innerWidth && y < innerHeight) {
        const hit = document.elementFromPoint(x, y);
        if (hit && !el.contains(hit) && !hit.contains(el) && !hit.closest(OVERLAY)) problem = { kind: 'covered', by: 0, under: describe(hit) };
      }
    }
    if (problem) {
      seen.add(el);
      findings.push({ ...problem, where: describe(el), text: node.textContent.trim().slice(0, 60) });
    }
  }
  return findings;
})()`;

/** One line per finding, for a test failure or a report. */
export function formatTextFit(screen, findings) {
  return findings.map(f => `  ${screen}: ${f.kind}${f.by ? ` by ${f.by}px` : ''}${f.under ? ` under ${f.under}` : ''}, "${f.text}" at ${f.where}`).join('\n');
}
