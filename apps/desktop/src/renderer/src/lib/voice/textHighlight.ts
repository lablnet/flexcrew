/**
 * Locating a spoken sentence inside a rendered message, for the "Read aloud" highlight.
 *
 * Spoken sentences come from the speech chunker (markdown stripped, links reduced to their label,
 * code blocks replaced with a short cue), while the message on screen is rendered markdown split
 * across many text nodes. Both sides are reduced to the same canonical form — lower-case letters,
 * marks and digits only — so emphasis, punctuation, list bullets and whitespace differences
 * (including text nodes from different blocks with no space between them) never prevent a match.
 * Every canonical character remembers which text node and offset it came from, so a match maps
 * back to a DOM Range without modifying the rendered DOM.
 *
 * The first half of this module is pure (string segments in, positions out) and unit-tested; the
 * second half adapts it to the DOM and the CSS Custom Highlight API.
 */

/** A position inside the list of text segments (a DOM text node and a UTF-16 offset in it). */
export interface TextPoint {
  segment: number;
  offset: number;
}

/** A located span; `end` is exclusive. */
export interface TextSpan {
  start: TextPoint;
  end: TextPoint;
}

/** Characters that carry meaning when comparing spoken and displayed text. */
const SIGNIFICANT = /[\p{L}\p{M}\p{N}]/u;

/** How many leading words the fallback search uses when the whole sentence is not found. */
const PREFIX_WORDS = 6;

/** Shortest canonical prefix trusted for the fallback, so tiny fragments don't match by chance. */
const MIN_PREFIX_CHARS = 8;

/** Canonical form of one code point: lower-cased significant characters, or '' when ignored. */
function canonicalChar(char: string): string {
  if (!SIGNIFICANT.test(char)) return '';
  // Lower-casing can lengthen a character (e.g. "İ"); keep only significant output characters.
  let out = '';
  for (const c of char.toLowerCase()) if (SIGNIFICANT.test(c)) out += c;
  return out;
}

/** Reduce text to its canonical comparison form (no positions). */
export function canonicalText(text: string): string {
  let out = '';
  for (const char of text) out += canonicalChar(char);
  return out;
}

/** Canonical text of all segments plus, per canonical character, where it came from. */
export interface CanonicalIndex {
  text: string;
  /** Source position of each canonical character (one entry per UTF-16 unit of `text`). */
  points: TextPoint[];
  /** Source length (UTF-16 units) of the code point each canonical character came from. */
  widths: number[];
}

/** Build the canonical index for an ordered list of text segments (e.g. text node contents). */
export function buildCanonicalIndex(segments: readonly string[]): CanonicalIndex {
  let text = '';
  const points: TextPoint[] = [];
  const widths: number[] = [];
  segments.forEach((segment, segmentIndex) => {
    let offset = 0;
    for (const char of segment) {
      const canonical = canonicalChar(char);
      for (let i = 0; i < canonical.length; i++) {
        points.push({ segment: segmentIndex, offset });
        widths.push(char.length);
      }
      text += canonical;
      offset += char.length;
    }
  });
  return { text, points, widths };
}

/** Map a canonical [from, to) range back to source positions. */
function toSpan(index: CanonicalIndex, from: number, to: number): TextSpan {
  const start = index.points[from]!;
  const last = index.points[to - 1]!;
  return { start: { ...start }, end: { segment: last.segment, offset: last.offset + index.widths[to - 1]! } };
}

/** Canonical form of a sentence's first `PREFIX_WORDS` words, or null when that is the whole thing. */
function sentencePrefix(sentence: string, full: string): string | null {
  const words = sentence.split(/\s+/).filter((w) => canonicalText(w).length > 0);
  if (words.length <= PREFIX_WORDS) return null;
  const prefix = canonicalText(words.slice(0, PREFIX_WORDS).join(' '));
  return prefix.length >= MIN_PREFIX_CHARS && prefix !== full ? prefix : null;
}

/**
 * Find `sentence` in the indexed text at or after canonical offset `from`.
 * Returns the canonical range, or null when it does not appear (e.g. the spoken code-block cue).
 * When only the sentence's first words are found (the chunker rewrote something later in it, such
 * as a bare URL), the range covers about the sentence's length from there.
 */
export function findCanonicalRange(index: CanonicalIndex, sentence: string, from = 0): { from: number; to: number } | null {
  const needle = canonicalText(sentence);
  if (!needle) return null;
  const exact = index.text.indexOf(needle, from);
  if (exact !== -1) return { from: exact, to: exact + needle.length };
  const prefix = sentencePrefix(sentence, needle);
  if (!prefix) return null;
  const start = index.text.indexOf(prefix, from);
  if (start === -1) return null;
  return { from: start, to: Math.min(index.text.length, start + needle.length) };
}

/**
 * Locate sentence `target` of `sentences` within the segments. Earlier sentences are matched first,
 * each search continuing after the previous match, so repeated phrases highlight in reading order.
 * Sentences that cannot be found are skipped without moving the cursor. Never throws.
 */
export function locateSentence(segments: readonly string[], sentences: readonly string[], target: number): TextSpan | null {
  if (target < 0 || target >= sentences.length) return null;
  const index = buildCanonicalIndex(segments);
  if (!index.text) return null;
  let cursor = 0;
  for (let i = 0; i <= target; i++) {
    const range = findCanonicalRange(index, sentences[i]!, cursor);
    if (i === target) return range && range.to > range.from ? toSpan(index, range.from, range.to) : null;
    if (range) cursor = range.to;
  }
  return null;
}

/**
 * Elements whose text is never spoken and must not take part in matching: code blocks (the chunker
 * replaces them with a cue), diagrams, and controls such as a code block's Copy button. Inline code
 * is spoken, so a `<code>` only counts as a block when it sits directly in a block container.
 */
export function isUnspokenElement(tagName: string, parentTagName: string | null, ariaHidden: boolean): boolean {
  const tag = tagName.toUpperCase();
  if (ariaHidden) return true;
  if (tag === 'PRE' || tag === 'SVG' || tag === 'BUTTON' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return true;
  if (tag === 'CODE') {
    const parent = parentTagName?.toUpperCase() ?? '';
    return parent === 'DIV' || parent === 'PRE';
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// DOM adapters
// ---------------------------------------------------------------------------------------------

/** Name of the CSS highlight registered for read-aloud (styled by `::highlight(...)` in index.css). */
export const READ_ALOUD_HIGHLIGHT = 'flexcrew-read-aloud';

/** Whether the CSS Custom Highlight API is available (Chromium/Electron). */
export function supportsTextHighlights(): boolean {
  return typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';
}

/** Text nodes under `root` in document order, skipping unspoken content. */
export function collectSpokenTextNodes(root: Element): Text[] {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      const el = node as Element;
      return isUnspokenElement(el.tagName, el.parentElement?.tagName ?? null, el.getAttribute('aria-hidden') === 'true')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_SKIP;
    },
  });
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  return nodes;
}

/** A DOM Range over sentence `target` inside `root`, or null when it can't be found. */
export function rangeForSentence(root: Element, sentences: readonly string[], target: number): Range | null {
  const nodes = collectSpokenTextNodes(root);
  const span = locateSentence(nodes.map((n) => n.data), sentences, target);
  if (!span) return null;
  try {
    const range = root.ownerDocument.createRange();
    range.setStart(nodes[span.start.segment]!, span.start.offset);
    range.setEnd(nodes[span.end.segment]!, span.end.offset);
    return range;
  } catch {
    return null; // the DOM changed under us; show no highlight rather than fail
  }
}

/**
 * Show `range` as the read-aloud highlight. Returns the Highlight so the caller can later remove
 * exactly its own highlight (another message may have replaced it since).
 */
export function showReadAloudHighlight(range: Range): Highlight {
  const highlight = new Highlight(range);
  CSS.highlights.set(READ_ALOUD_HIGHLIGHT, highlight);
  return highlight;
}

/** Remove the read-aloud highlight if it is still `highlight`. */
export function clearReadAloudHighlight(highlight: Highlight): void {
  if (CSS.highlights.get(READ_ALOUD_HIGHLIGHT) === highlight) CSS.highlights.delete(READ_ALOUD_HIGHLIGHT);
}

/** Nearest ancestor that scrolls vertically, or null for the page itself. */
function scrollParent(el: Element | null): Element | null {
  for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

/** Scroll the highlighted text into view, but only when it is currently off screen. `scroll` follows the motion setting. */
export function revealRangeIfHidden(range: Range, scroll: ScrollBehavior = 'smooth'): void {
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return;
  const anchor = range.startContainer.parentElement;
  const scroller = scrollParent(anchor);
  const bounds = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  if (rect.top >= bounds.top && rect.bottom <= bounds.bottom) return;
  anchor?.scrollIntoView({ block: 'nearest', behavior: scroll });
}
