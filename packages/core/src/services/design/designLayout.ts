/**
 * Deterministic layout checks for design artboards.
 *
 * The canvas positions every element by explicit x/y/width/height, and text grows past its declared
 * box when it wraps. This module estimates the real rendered extent of each element and reports
 * overlaps, clipped text and out-of-bounds layers with concrete fixes, so the agent can correct
 * them instead of discovering a collision visually. Everything here is pure (no I/O).
 */
import type { DesignArtboard, DesignElement } from '../../types/design.js';

export type LayoutProblemKind =
  | 'overlap'
  | 'text-overflow'
  | 'text-clipped'
  | 'out-of-bounds'
  | 'tight-spacing'
  | 'tiny-text';

export interface LayoutProblem {
  kind: LayoutProblemKind;
  severity: 'error' | 'warning';
  elementId: string;
  /** Second element for pairwise problems. */
  otherElementId?: string;
  message: string;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextMetrics {
  lines: number;
  width: number;
  height: number;
  /** Width of the longest unbreakable word (it overflows the box when wider than the box). */
  longestWord: number;
}

/** Smallest vertical gap between stacked siblings before it is reported as touching. */
const MIN_GAP = 4;
/** Intersections thinner than this are treated as touching edges, not overlap. */
const OVERLAP_TOLERANCE = 2;
const MIN_FONT_SIZE = 10;
const DEFAULT_LINE_HEIGHT = 1.4;
const MAX_REPORTED = 40;

const CONTAINER_TYPES = new Set(['frame', 'group']);
const LINE_TYPES = new Set(['line', 'divider']);

function label(el: DesignElement): string {
  return el.name ?? `${el.type} ${el.id}`;
}

function isWide(char: string): boolean {
  // Emoji and CJK glyphs are roughly a full em wide.
  return /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠]|\p{Extended_Pictographic}/u.test(char);
}

function charWidth(char: string, fontSize: number, bold: boolean): number {
  if (isWide(char)) return fontSize * 1.05;
  if (char === ' ') return fontSize * 0.3;
  if (/[iljtfI.,:;'|!]/.test(char)) return fontSize * 0.3;
  if (/[mwMW@]/.test(char)) return fontSize * 0.82;
  if (/[A-Z0-9]/.test(char)) return fontSize * (bold ? 0.66 : 0.62);
  return fontSize * (bold ? 0.58 : 0.54);
}

function isBold(el: DesignElement): boolean {
  const w = el.fontWeight;
  if (typeof w === 'number') return w >= 600;
  return w === 'bold' || w === 'bolder' || (typeof w === 'string' && Number(w) >= 600);
}

/** Real fonts vary (and fall back to wider ones), so text is measured a little wide on purpose. */
const WIDTH_SAFETY = 1.08;

function measure(text: string, fontSize: number, bold: boolean, letterSpacing = 0): number {
  let width = 0;
  for (const ch of text) width += charWidth(ch, fontSize, bold) + letterSpacing;
  return width * WIDTH_SAFETY;
}

/** Estimates wrapped text size inside `maxWidth` (words wrap, explicit newlines break). */
export function estimateTextMetrics(el: DesignElement, maxWidth: number): TextMetrics {
  const fontSize = el.fontSize ?? 16;
  const bold = isBold(el);
  const spacing = el.letterSpacing ?? 0;
  const lineHeight = fontSize * (el.lineHeight ?? DEFAULT_LINE_HEIGHT);
  const space = measure(' ', fontSize, bold, spacing);
  let lines = 0;
  let widest = 0;
  let longestWord = 0;

  for (const paragraph of (el.text ?? '').split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines += 1;
      continue;
    }
    let current = 0;
    let lineCount = 1;
    for (const word of words) {
      const w = measure(word, fontSize, bold, spacing);
      longestWord = Math.max(longestWord, w);
      if (current === 0) {
        current = w;
      } else if (current + space + w <= maxWidth) {
        current += space + w;
      } else {
        widest = Math.max(widest, current);
        lineCount += 1;
        current = w;
      }
    }
    widest = Math.max(widest, current);
    lines += lineCount;
  }
  return {
    lines,
    width: Math.min(Math.max(widest, 0), Math.max(maxWidth, widest)),
    height: lines * lineHeight,
    longestWord,
  };
}

/** Absolute position (artboard space) of every element; unknown parents fall back to the element's own x/y. */
export function resolveAbsolutePositions(elements: DesignElement[]): Map<string, { x: number; y: number }> {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const cache = new Map<string, { x: number; y: number }>();
  const resolve = (el: DesignElement, seen: Set<string>): { x: number; y: number } => {
    const cached = cache.get(el.id);
    if (cached) return cached;
    let pos = { x: el.x, y: el.y };
    const parent = el.parentId ? byId.get(el.parentId) : undefined;
    if (parent && !seen.has(parent.id)) {
      seen.add(el.id);
      const parentPos = resolve(parent, seen);
      pos = { x: parentPos.x + el.x, y: parentPos.y + el.y };
    }
    cache.set(el.id, pos);
    return pos;
  };
  for (const el of elements) resolve(el, new Set());
  return cache;
}

/** Text boxes are only as tall as declared; this returns the height the text really needs. */
export function requiredTextHeight(el: DesignElement): number {
  const metrics = estimateTextMetrics(el, Math.max(el.width, 1));
  return Math.ceil(metrics.height);
}

/**
 * Grows each text element's height to the space its text actually needs, so stored coordinates match
 * what is drawn. Returns the changed elements' ids alongside the new list.
 */
export function fitTextHeights(elements: DesignElement[]): { elements: DesignElement[]; adjusted: string[] } {
  const adjusted: string[] = [];
  const next = elements.map((el) => {
    if (el.type !== 'text' || !el.text) return el;
    const needed = requiredTextHeight(el);
    if (needed <= el.height) return el;
    adjusted.push(el.id);
    return { ...el, height: needed };
  });
  return { elements: next, adjusted };
}

/** Visual rectangle used for collisions: text is as wide as its longest line, aligned like the text. */
function visualRect(el: DesignElement, abs: { x: number; y: number }): Rect {
  if (el.type !== 'text' || !el.text) {
    return { x: abs.x, y: abs.y, width: el.width, height: el.height };
  }
  const metrics = estimateTextMetrics(el, Math.max(el.width, 1));
  const height = Math.max(el.height, metrics.height);
  if (metrics.lines > 1 || metrics.width >= el.width) {
    return { x: abs.x, y: abs.y, width: el.width, height };
  }
  const slack = el.width - metrics.width;
  const offset = el.textAlign === 'center' ? slack / 2 : el.textAlign === 'right' ? slack : 0;
  return { x: abs.x + offset, y: abs.y, width: metrics.width, height };
}

function intersection(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right - x <= OVERLAP_TOLERANCE || bottom - y <= OVERLAP_TOLERANCE) return null;
  return { x, y, width: right - x, height: bottom - y };
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - 1 &&
    inner.y >= outer.y - 1 &&
    inner.x + inner.width <= outer.x + outer.width + 1 &&
    inner.y + inner.height <= outer.y + outer.height + 1
  );
}

/** Surfaces drawn behind content: a card or panel that fully contains a sibling is layering, not a collision. */
function isSurface(el: DesignElement): boolean {
  return el.type !== 'text' && !LINE_TYPES.has(el.type);
}

function isChecked(el: DesignElement): boolean {
  return el.visible !== false && !el.rotation && !el.allowOverlap && !LINE_TYPES.has(el.type);
}

function round(n: number): number {
  return Math.round(n);
}

function overlapProblem(a: DesignElement, ra: Rect, b: DesignElement, rb: Rect): LayoutProblem {
  // Suggest moving whichever element sits lower, relative to its own parent coordinates.
  const [upper, lower, upperRect] = ra.y <= rb.y ? [a, b, ra] : [b, a, rb];
  const targetY = round(upperRect.y + upperRect.height + MIN_GAP * 2);
  const parentOffset = (lower === a ? ra : rb).y - lower.y;
  const suggestedY = round(targetY - parentOffset);
  const kind = a.type === 'text' || b.type === 'text' ? 'text collision' : 'overlap';
  return {
    kind: 'overlap',
    severity: 'error',
    elementId: a.id,
    otherElementId: b.id,
    message:
      `${kind}: "${label(a)}" overlaps "${label(b)}" ` +
      `(${round(ra.x)},${round(ra.y)} ${round(ra.width)}×${round(ra.height)} vs ` +
      `${round(rb.x)},${round(rb.y)} ${round(rb.width)}×${round(rb.height)}). ` +
      `Move "${label(lower)}" down to y=${suggestedY} (below "${label(upper)}") or shrink/resize one of them; ` +
      `set allowOverlap:true only if the overlap is deliberate.`,
  };
}

function checkSiblings(siblings: DesignElement[], abs: Map<string, { x: number; y: number }>): LayoutProblem[] {
  const problems: LayoutProblem[] = [];
  const items = siblings
    .filter(isChecked)
    .map((el) => ({ el, rect: visualRect(el, abs.get(el.id) ?? { x: el.x, y: el.y }) }));

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const hit = intersection(a.rect, b.rect);
      if (!hit) {
        const gap = verticalGap(a.rect, b.rect);
        if (
          gap !== null &&
          gap >= 0 &&
          gap < MIN_GAP &&
          a.el.type === 'text' &&
          b.el.type === 'text' &&
          horizontalOverlap(a.rect, b.rect) > 0
        ) {
          problems.push({
            kind: 'tight-spacing',
            severity: 'warning',
            elementId: a.el.id,
            otherElementId: b.el.id,
            message: `"${label(a.el)}" and "${label(b.el)}" are only ${round(gap)}px apart — leave at least ${MIN_GAP * 2}px between stacked text.`,
          });
        }
        continue;
      }
      // A surface that fully contains a sibling is layering (card behind its content).
      if (isSurface(a.el) && contains(a.rect, b.rect)) continue;
      if (isSurface(b.el) && contains(b.rect, a.rect)) continue;
      problems.push(overlapProblem(a.el, a.rect, b.el, b.rect));
    }
  }
  return problems;
}

/**
 * Content layers (everything but frames/groups) that sit in different parents never meet in the
 * sibling check, yet can still collide on screen (e.g. a label in a card vs. text on the page).
 * They are compared in artboard coordinates.
 */
function checkAcrossParents(elements: DesignElement[], abs: Map<string, { x: number; y: number }>): LayoutProblem[] {
  const leaves = elements
    .filter((el) => isChecked(el) && !CONTAINER_TYPES.has(el.type))
    .map((el) => ({ el, rect: visualRect(el, abs.get(el.id) ?? { x: el.x, y: el.y }) }));
  const problems: LayoutProblem[] = [];
  for (let i = 0; i < leaves.length; i++) {
    for (let j = i + 1; j < leaves.length; j++) {
      const a = leaves[i];
      const b = leaves[j];
      if ((a.el.parentId ?? '') === (b.el.parentId ?? '')) continue; // already covered as siblings
      if (!intersection(a.rect, b.rect)) continue;
      if (isSurface(a.el) && contains(a.rect, b.rect)) continue;
      if (isSurface(b.el) && contains(b.rect, a.rect)) continue;
      problems.push(overlapProblem(a.el, a.rect, b.el, b.rect));
    }
  }
  return problems;
}

function horizontalOverlap(a: Rect, b: Rect): number {
  return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
}

function verticalGap(a: Rect, b: Rect): number | null {
  const [upper, lower] = a.y <= b.y ? [a, b] : [b, a];
  return lower.y - (upper.y + upper.height);
}

function checkText(el: DesignElement): LayoutProblem[] {
  const problems: LayoutProblem[] = [];
  const text = el.text ?? '';
  if (!text.trim()) return problems;
  const fontSize = el.fontSize ?? 16;

  if (fontSize < MIN_FONT_SIZE) {
    problems.push({
      kind: 'tiny-text',
      severity: 'warning',
      elementId: el.id,
      message: `"${label(el)}" uses ${fontSize}px text — keep text at ${MIN_FONT_SIZE}px or larger (11–12px for captions).`,
    });
  }

  if (el.type === 'text') {
    const metrics = estimateTextMetrics(el, Math.max(el.width, 1));
    if (metrics.longestWord > el.width + 1) {
      problems.push({
        kind: 'text-overflow',
        severity: 'error',
        elementId: el.id,
        message: `"${label(el)}": the word "${longestWordIn(text)}" is wider than the ${round(el.width)}px box — widen it to at least ${Math.ceil(metrics.longestWord)}px or reduce fontSize.`,
      });
    }
    if (metrics.height > el.height + 1) {
      problems.push({
        kind: 'text-overflow',
        severity: 'error',
        elementId: el.id,
        message: `"${label(el)}" needs ${Math.ceil(metrics.height)}px height for ${metrics.lines} line(s) but has ${round(el.height)}px; it spills over whatever is below. Set height:${Math.ceil(metrics.height)} and move the next element down.`,
      });
    }
    return problems;
  }

  // Shapes that draw their own label (button, input, icon, checkbox box...) are padded on every side.
  if (!CONTAINER_TYPES.has(el.type) && !LINE_TYPES.has(el.type) && el.type !== 'image') {
    const padding = el.padding ?? (el.type === 'card' ? 24 : el.type === 'button' ? 12 : 16);
    const inner = Math.max(el.width - padding * 2, 1);
    const metrics = estimateTextMetrics(el, inner);
    const needed = Math.ceil(metrics.height + padding * 2);
    if (metrics.longestWord > inner + 1) {
      problems.push({
        kind: 'text-clipped',
        severity: 'error',
        elementId: el.id,
        message: `"${label(el)}": label "${text}" does not fit — it needs ~${Math.ceil(metrics.longestWord + padding * 2)}px width (has ${round(el.width)}px incl. ${padding}px padding each side). Widen it, shorten the label, or set a smaller padding (e.g. padding:0 for small icon/checkbox boxes).`,
      });
    }
    if (needed > el.height + 1) {
      problems.push({
        kind: 'text-clipped',
        severity: 'error',
        elementId: el.id,
        message: `"${label(el)}" is ${round(el.height)}px tall but its ${fontSize}px text plus ${padding}px padding needs ${needed}px — it will render larger than declared and collide with neighbours. Increase height to ${needed} or set padding:0.`,
      });
    }
  }
  return problems;
}

function longestWordIn(text: string): string {
  return text.split(/\s+/).reduce((best, w) => (w.length > best.length ? w : best), '');
}

function checkBounds(
  el: DesignElement,
  parent: DesignElement | undefined,
  artboard: DesignArtboard,
): LayoutProblem[] {
  if (!isChecked(el) && el.allowOverlap !== true) return [];
  const height = el.type === 'text' && el.text ? Math.max(el.height, requiredTextHeight(el)) : el.height;
  const bounds = parent ?? { width: artboard.width, height: artboard.height, name: artboard.name, type: 'artboard' };
  if (el.x >= -1 && el.y >= -1 && el.x + el.width <= bounds.width + 1 && el.y + height <= bounds.height + 1) return [];
  const where = parent ? `"${label(parent)}"` : `artboard "${artboard.name}"`;
  return [
    {
      kind: 'out-of-bounds',
      severity: el.type === 'text' ? 'error' : 'warning',
      elementId: el.id,
      message: `"${label(el)}" (${round(el.x)},${round(el.y)} ${round(el.width)}×${round(height)}) extends outside ${where} (${round(bounds.width)}×${round(bounds.height)}) and is clipped or off-screen.`,
    },
  ];
}

/** Runs every layout check on one artboard. Errors first, capped to keep agent feedback readable. */
export function checkArtboardLayout(artboard: DesignArtboard): LayoutProblem[] {
  const elements = artboard.elements.filter((e) => e.visible !== false);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const abs = resolveAbsolutePositions(elements);
  const problems: LayoutProblem[] = [];

  // Group siblings by parent ('' = artboard root).
  const groups = new Map<string, DesignElement[]>();
  for (const el of elements) {
    const key = el.parentId && byId.has(el.parentId) ? el.parentId : '';
    const list = groups.get(key) ?? [];
    list.push(el);
    groups.set(key, list);
  }
  for (const siblings of groups.values()) problems.push(...checkSiblings(siblings, abs));
  problems.push(...checkAcrossParents(elements, abs));

  for (const el of elements) {
    const parent = el.parentId ? byId.get(el.parentId) : undefined;
    problems.push(...checkText(el));
    problems.push(...checkBounds(el, parent, artboard));
  }

  return problems.sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error')).slice(0, MAX_REPORTED);
}

export interface StackOptions {
  direction?: 'vertical' | 'horizontal';
  gap?: number;
  padding?: number;
}

/**
 * Auto-layout: re-flows the direct children of `parentId` into a row or column in their current
 * visual order, using real text heights, so spacing is exact and nothing can collide.
 */
export function stackChildren(elements: DesignElement[], parentId: string, options: StackOptions = {}): DesignElement[] {
  const direction = options.direction ?? 'vertical';
  const gap = options.gap ?? 12;
  const padding = options.padding ?? 0;
  const children = elements
    .filter((e) => e.parentId === parentId && e.visible !== false && e.locked !== true && !e.allowOverlap)
    .sort((a, b) => (direction === 'vertical' ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y));

  const placed = new Map<string, DesignElement>();
  let cursor = padding;
  for (const child of children) {
    const size = child.type === 'text' && child.text ? { ...child, height: Math.max(child.height, requiredTextHeight(child)) } : child;
    placed.set(
      child.id,
      direction === 'vertical' ? { ...size, y: cursor } : { ...size, x: cursor },
    );
    cursor += (direction === 'vertical' ? size.height : size.width) + gap;
  }
  return elements.map((e) => placed.get(e.id) ?? e);
}

/** Renders problems as the text the agent reads after updating the canvas. */
export function formatLayoutProblems(artboardName: string, problems: LayoutProblem[]): string {
  if (problems.length === 0) return `[LAYOUT OK] No overlaps or clipped text on "${artboardName}".`;
  const errors = problems.filter((p) => p.severity === 'error').length;
  const lines = [
    `[LAYOUT PROBLEMS] "${artboardName}": ${errors} error(s), ${problems.length - errors} warning(s). Fix them with update_design_canvas (or auto_layout) before continuing:`,
  ];
  for (const p of problems) {
    lines.push(`- ${p.severity === 'error' ? 'ERROR' : 'warn'} ${p.message}`);
  }
  return lines.join('\n');
}
