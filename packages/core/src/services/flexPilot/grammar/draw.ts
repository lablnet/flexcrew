/**
 * Draw lines: shapes, ink and the answer card on the overlay. One line per
 * drawing, in the same stream as click and type, matching the reference
 * grammar so recorded plans carry over:
 *
 *     box X Y W H ["label"]        box #N ["label"]          (highlight = box)
 *     circle X Y R ["label"]       circle #N ["label"]
 *     ellipse X Y W H ["label"]    ellipse #N ["label"]
 *     line X1 Y1 X2 Y2             arrow X1 Y1 X2 Y2 ["label"]   arrow #N ["label"]
 *     stroke X1 Y1 X2 Y2 ...       (a smoothed freehand path, 2-48 points)
 *     step K X Y ["label"]         step K #N ["label"]       (numbered badge 1-99)
 *     label X Y "text"             label #N "text"
 *     card X Y "text"              card #N "text"            (\n for lines)
 *     text X Y "text"
 *     pen X Y DX DY [...]          marker X Y DX DY [...]    (paced ink, relative moves)
 *     erase @id | erase X Y W H    clear
 *     answer "markdown"            answer #N "..." | answer X Y "..."
 *
 * Options after the geometry and text, in any order: `@id` (or `id=name`),
 * `color=red|#RRGGBB[AA]` (or a bare colour name), `keep`, `icon=star.fill`,
 * `width=N`, `speed=N|slow|normal|fast`, `straight` (arrows).
 *
 * A drawing only shows; it never acts. Its text is untrusted model output:
 * text that asks for a password or code is refused (a drawing could pass for
 * a system prompt), links lose their targets, and an icon may not wear the
 * system's marks.
 */

import { isPrintable, charCount, collapseSpaces, quote, roundHalfEven, startsUpperCase, unquote } from './text.js';
import type { DrawArgs, DrawShape, ParsedLine, PilotCommand, PilotElementTable, RejectedLine } from './types.js';

/** Shapes a line may name (after aliases); `clear` takes nothing. */
export const DRAW_SHAPES: ReadonlySet<DrawShape> = new Set<DrawShape>([
  'box', 'highlight', 'circle', 'ellipse', 'line', 'arrow', 'stroke', 'step', 'label', 'card', 'text', 'pen', 'marker',
  'erase', 'answer', 'clear',
]);

export const DRAW_ALIASES: Readonly<Record<string, DrawShape>> = {
  rect: 'box',
  rectangle: 'box',
  oval: 'ellipse',
  polyline: 'stroke',
  highlighter: 'marker',
  badge: 'step',
  eraser: 'erase',
  callout: 'card',
};

/** Shapes that also take `#N` (an element of the turn's table) instead of a place. */
export const ELEMENT_SHAPES: ReadonlySet<DrawShape> = new Set<DrawShape>([
  'box', 'highlight', 'circle', 'ellipse', 'arrow', 'step', 'label', 'card', 'answer',
]);

export const DRAW_LIMITS = {
  label: 120,
  text: 120,
  card: 600,
  answer: 4000,
  strokePoints: 48,
  inkMoves: 64,
  step: 99,
  width: 24,
  minSpeed: 50,
  maxSpeed: 4000,
  /** A colour's alpha (#RRGGBBAA) is at least this: no near-invisible marks. */
  minAlpha: 0x40,
} as const;

export const SPEED_PRESETS: Readonly<Record<string, number>> = { slow: 300, normal: 700, fast: 1600 };
export const DRAW_COLORS = [
  'red', 'orange', 'yellow', 'green', 'mint', 'teal', 'cyan', 'blue', 'indigo', 'purple', 'pink', 'brown', 'gray', 'white', 'black',
] as const;
/** Icons a drawing may not wear: they would pass a mark off as the system's. */
export const REFUSED_ICONS: ReadonlySet<string> = new Set(['apple.logo', 'applelogo']);

const COLORS: ReadonlySet<string> = new Set(DRAW_COLORS);
const ID = /^[A-Za-z0-9_-]{1,24}$/;
const HEX = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ICON = /^[a-z0-9.]{1,48}$/;
const NUM = /^-?\d+(?:\.\d+)?$/;
const ELEM = /^#(\d{1,6})$/;
const TOKEN = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,"']+/y;
const SEP = /[\s,]*/y;
// Text that asks the user for a credential. Freefall-compatible wording.
const ASKS_SECRET =
  /\b(?:enter|type|give|send|share|tell|provide|paste|input|write|re-?enter|confirm|submit|say|read out|what(?:'s| is))\b[^.\n]{0,30}?\b(?:password|passcode|passphrase|pin|(?:verification|security|one[- ]time|2fa|login|sms|authentication) code)s?\b/i;
const MD_LINK = /\[([^\]\n]*)\]\(([^)\n]*)\)/g;
const AUTOLINK = /<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\s]*)>/g;

const NUM_COUNT: Partial<Record<DrawShape, number>> = {
  box: 4, highlight: 4, ellipse: 4, circle: 3, line: 4, arrow: 4, label: 2, card: 2, text: 2,
};
const NEEDS: Partial<Record<DrawShape, string>> = {
  box: 'box needs X Y W H or #N',
  highlight: 'highlight needs X Y W H',
  ellipse: 'ellipse needs X Y W H or #N',
  circle: 'circle needs X Y R',
  line: 'line needs X1 Y1 X2 Y2',
  arrow: 'arrow needs X1 Y1 X2 Y2',
  label: 'label needs X Y "text" or #N "text"',
  card: 'card needs X Y "text" or #N "text"',
  text: 'text needs X Y "text"',
  stroke: 'stroke needs 2-48 points: X1 Y1 X2 Y2 ...',
  step: 'step needs K X Y or K #N',
  erase: 'erase needs @id or X Y W H',
  answer: 'answer needs "text" (answer "...", answer #N "...", answer X Y "...")',
};
const LABELED: ReadonlySet<DrawShape> = new Set<DrawShape>(['box', 'highlight', 'circle', 'ellipse', 'arrow', 'step']);
const NEEDS_TEXT: ReadonlySet<DrawShape> = new Set<DrawShape>(['label', 'card', 'text', 'answer']);
const WIDTHS: ReadonlySet<DrawShape> = new Set<DrawShape>(['line', 'arrow', 'stroke', 'pen', 'marker', 'box', 'highlight', 'circle', 'ellipse']);
const ICONS: ReadonlySet<DrawShape> = new Set<DrawShape>(['label', 'card', 'step', 'answer']);
const PACED: ReadonlySet<DrawShape> = new Set<DrawShape>(['stroke', 'pen', 'marker']);
const RECTS: ReadonlySet<DrawShape> = new Set<DrawShape>(['box', 'highlight', 'ellipse']);

/** True when drawn text asks the user for a password or a code. */
export function asksForSecret(text: string): boolean {
  return ASKS_SECRET.test(text);
}

/** Markdown links become their text: nothing on the overlay opens a page in one click. */
export function stripLinks(text: string): string {
  return text.replace(MD_LINK, '$1').replace(AUTOLINK, '$1');
}

/** The shape a word names, through aliases, or null. */
export function drawShapeOf(word: string): DrawShape | null {
  const w = word.toLowerCase();
  const shape = Object.prototype.hasOwnProperty.call(DRAW_ALIASES, w) ? DRAW_ALIASES[w] : w;
  return DRAW_SHAPES.has(shape as DrawShape) ? (shape as DrawShape) : null;
}

export interface DrawLineContext {
  /** The line as cleaned by the line parser. */
  raw: string;
  index: number;
  /** The word the line started with (`Box` with a capital is prose when it does not parse). */
  verbWord: string;
  width?: number;
  height?: number;
  elements?: PilotElementTable;
}

/** One draw line: a command, a rejection, or null for prose ("Label the field"). */
export function parseDrawLine(shape: DrawShape, rest: string, ctx: DrawLineContext): ParsedLine | null {
  const prose = startsUpperCase(ctx.verbWord);
  const bad = (reason: string): RejectedLine | null => (prose ? null : { kind: 'rejected', raw: ctx.raw, reason, index: ctx.index });

  if (shape === 'clear') return rest ? null : build(ctx, { shape: 'clear' });
  let toks = tokens(rest);
  if (typeof toks === 'string') return bad(toks);
  if (shape === 'answer' && toks[0]?.startsWith(':')) {
    toks[0] = toks[0].slice(1);
    if (!toks[0]) toks.shift();
  }
  const first = toks[0] ?? '';
  let starts = first !== '' && (number(first) !== null || ELEM.test(first) || isQuotedToken(first) || (shape === 'erase' && first.startsWith('@')));
  if (shape === 'answer' && toks.length > 0 && !starts && !prose) {
    // `answer The menu is at the top`: the rest is the text.
    const body = rest.replace(/^:+/, '').trim().replace(/"/g, '\\"');
    toks = [`"${body}"`];
    starts = true;
  }
  if (!starts) return null;

  const args: DrawArgs = { shape };
  let i = 0;
  if (shape === 'step') {
    const k = number(first);
    if (k === null) return bad(NEEDS.step as string);
    if (k < 1 || k > DRAW_LIMITS.step) return bad(`step number must be 1-${DRAW_LIMITS.step}`);
    args.n = k;
    i = 1;
  }
  let element: number | null = null;
  const nums: number[] = [];
  const elementMatch = i < toks.length ? ELEM.exec(toks[i]) : null;
  if (elementMatch) {
    if (!ELEMENT_SHAPES.has(shape)) return bad(`${shape} takes coordinates, not #N`);
    element = Number(elementMatch[1]);
    i++;
  } else {
    for (let v = i < toks.length ? number(toks[i]) : null; v !== null; v = i < toks.length ? number(toks[i]) : null) {
      nums.push(v);
      i++;
    }
  }
  let text: string | null = null;
  if (i < toks.length && isQuotedToken(toks[i])) {
    const read = drawText(toks[i], shape);
    if (read.error !== undefined) return bad(read.error);
    if (!LABELED.has(shape) && !NEEDS_TEXT.has(shape)) return bad(`${shape} takes no text`);
    text = read.text;
    i++;
  }
  const opts = options(shape, toks.slice(i));
  if (typeof opts === 'string') return bad(opts);
  if (NEEDS_TEXT.has(shape) && text === null) return bad(NEEDS[shape] as string);

  if (element !== null) {
    if (!ctx.elements) return bad('no element table this turn; use coordinates');
    const el = ctx.elements.get(element);
    if (!el || typeof el !== 'object') return bad(`no element #${element} in the table`);
    args.el = element;
    args.element = el;
    if (ctx.elements.table !== undefined) args.table = ctx.elements.table;
  } else {
    const placed = place(shape, nums, opts, ctx);
    if (typeof placed === 'string') return bad(placed);
    Object.assign(args, placed);
  }
  if (text !== null) {
    if (NEEDS_TEXT.has(shape)) args.text = text;
    else args.label = text;
  }
  Object.assign(args, opts);
  return build(ctx, args);
}

function build(ctx: DrawLineContext, args: DrawArgs): PilotCommand {
  const command = { kind: 'command', verb: 'draw', args, raw: ctx.raw, index: ctx.index } as PilotCommand;
  const raw = formatDraw(args);
  return raw === ctx.raw ? command : { ...command, raw, source: ctx.raw };
}

/** Geometry for a drawing at a place, checked against the frame; a string is the refusal. */
function place(shape: DrawShape, nums: number[], opts: Partial<DrawArgs>, ctx: DrawLineContext): Partial<DrawArgs> | string {
  const { width: w, height: h } = ctx;
  const inside = (x: number, y: number) => (w === undefined || h === undefined ? x >= 0 && y >= 0 : x >= 0 && x < w && y >= 0 && y < h);
  const n = nums.length;
  const count = NUM_COUNT[shape];
  if (count !== undefined) {
    if (n !== count) return NEEDS[shape] as string;
  } else if (shape === 'step') {
    if (n !== 2) return NEEDS.step as string;
  } else if (shape === 'stroke') {
    if (n % 2 || n < 4 || n > 2 * DRAW_LIMITS.strokePoints) return NEEDS.stroke as string;
  } else if (shape === 'pen' || shape === 'marker') {
    if (n % 2 || n < 4 || n > 2 + 2 * DRAW_LIMITS.inkMoves) return `${shape} needs X Y then 1-${DRAW_LIMITS.inkMoves} moves DX DY`;
  } else if (shape === 'erase') {
    const onlyId = n === 0 && opts.id !== undefined && Object.keys(opts).length === 1;
    if (!onlyId && (n !== 4 || Object.keys(opts).length !== 0)) return NEEDS.erase as string;
  } else if (shape === 'answer') {
    if (n !== 0 && n !== 2) return NEEDS.answer as string;
  }

  if (RECTS.has(shape) || (shape === 'erase' && n === 4)) {
    const [x, y, bw, bh] = nums;
    if (!inside(x, y)) return `${shape} corner ${x},${y} outside screenshot`;
    if (bw <= 0 || bh <= 0) return `${shape} needs positive W H`;
    if (w !== undefined && h !== undefined && (x + bw > w || y + bh > h)) return `${shape} ${x},${y} ${bw}x${bh} runs outside screenshot`;
    return { x, y, w: bw, h: bh };
  }
  if (shape === 'circle') {
    const [x, y, r] = nums;
    if (!inside(x, y)) return `circle centre ${x},${y} outside screenshot`;
    if (r <= 0) return 'circle needs a positive R';
    if (w !== undefined && h !== undefined && r > Math.max(w, h)) return 'circle R larger than the screenshot';
    return { x, y, r };
  }
  if (shape === 'line' || shape === 'arrow') {
    const [x1, y1, x2, y2] = nums;
    if (!(inside(x1, y1) && inside(x2, y2))) return `${shape} point outside screenshot`;
    if (x1 === x2 && y1 === y2) return `${shape} needs two different points`;
    return { x1, y1, x2, y2 };
  }
  if (shape === 'stroke') {
    const pts = pairs(nums);
    if (!pts.every(([x, y]) => inside(x, y))) return 'stroke point outside screenshot';
    return { pts };
  }
  if (shape === 'pen' || shape === 'marker') {
    const [x, y] = nums;
    const moves = pairs(nums.slice(2));
    if (!inside(x, y)) return `${shape} start ${x},${y} outside screenshot`;
    let cx = x;
    let cy = y;
    for (const [dx, dy] of moves) {
      cx += dx;
      cy += dy;
      if (!inside(cx, cy)) return `${shape} runs outside screenshot at ${cx},${cy}`;
    }
    return { x, y, moves };
  }
  if (n === 2) {
    const [x, y] = nums;
    if (!inside(x, y)) return `${shape} ${x},${y} outside screenshot`;
    return { x, y };
  }
  return {};
}

/** Canonical text of a draw line (what the overlay parses). */
export function formatDraw(a: DrawArgs): string {
  const shape = a.shape;
  const parts: string[] = [shape];
  if (shape === 'step' && a.n !== undefined) parts.push(String(a.n));
  if (a.el !== undefined) parts.push(`#${a.el}`);
  else if ((RECTS.has(shape) || shape === 'erase') && a.w !== undefined) parts.push(...[a.x, a.y, a.w, a.h].map(String));
  else if (shape === 'circle') parts.push(...[a.x, a.y, a.r].map(String));
  else if (shape === 'line' || shape === 'arrow') parts.push(...[a.x1, a.y1, a.x2, a.y2].map(String));
  else if (shape === 'stroke') parts.push(...(a.pts ?? []).flat().map(String));
  else if (shape === 'pen' || shape === 'marker') parts.push(String(a.x), String(a.y), ...(a.moves ?? []).flat().map(String));
  else if (a.x !== undefined) parts.push(String(a.x), String(a.y));
  if (a.label) parts.push(quote(a.label));
  if (a.text) parts.push(quote(a.text));
  if (a.id !== undefined) parts.push(`@${a.id}`);
  if (a.color !== undefined) parts.push(`color=${a.color}`);
  if (a.icon !== undefined) parts.push(`icon=${a.icon}`);
  if (a.width !== undefined) parts.push(`width=${a.width}`);
  if (a.speed !== undefined) parts.push(`speed=${a.speed}`);
  if (a.straight) parts.push('straight');
  if (a.keep) parts.push('keep');
  return parts.join(' ');
}

/** The words a drawing shows (labels, cards, answers), for history and logs. */
export function drawTextOf(a: DrawArgs): string {
  return a.text || a.label || '';
}

/**
 * A draw line written on the 0-1000 grid, in frame pixels. Places scale like
 * clicks, sizes like inspect and a radius by the mean side. A line whose ends,
 * or ink whose whole path, collapse to one pixel is refused.
 */
export function drawToFrame(
  command: PilotCommand & { verb: 'draw' },
  width: number,
  height: number,
  toPixel: (value: number, size: number) => number,
  toLength: (value: number, size: number) => number,
): ParsedLine {
  const a: DrawArgs = { ...command.args };
  if (a.el !== undefined) return command; // element shapes carry no coordinates
  const written = command.source ?? command.raw;
  const rejected = (reason: string): RejectedLine => ({ kind: 'rejected', raw: written, reason, index: command.index });
  for (const [kx, ky] of [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']] as const) {
    if (a[kx] !== undefined && a[ky] !== undefined) {
      a[kx] = toPixel(a[kx] as number, width);
      a[ky] = toPixel(a[ky] as number, height);
    }
  }
  if ((a.shape === 'line' || a.shape === 'arrow') && a.x1 === a.x2 && a.y1 === a.y2) {
    return rejected(`${a.shape} needs two different points in pixels`);
  }
  if (a.w !== undefined && a.h !== undefined) {
    // The grid includes 1000: a rounded extent can reach past the last pixel.
    a.w = Math.min(toLength(a.w, width), width - (a.x as number));
    a.h = Math.min(toLength(a.h, height), height - (a.y as number));
  }
  if (a.r !== undefined) a.r = toLength(a.r, Math.round((width + height) / 2));
  if (a.pts) a.pts = a.pts.map(([x, y]) => [toPixel(x, width), toPixel(y, height)] as [number, number]);
  if (a.moves && command.args.x !== undefined && command.args.y !== undefined) {
    // Scale each endpoint, then take differences: rounding single steps loses small moves and drifts.
    let gx = command.args.x;
    let gy = command.args.y;
    let x = a.x as number;
    let y = a.y as number;
    const moves: Array<[number, number]> = [];
    for (const [dx, dy] of a.moves) {
      gx += dx;
      gy += dy;
      const nx = toPixel(gx, width);
      const ny = toPixel(gy, height);
      moves.push([nx - x, ny - y]);
      x = nx;
      y = ny;
    }
    if (!moves.some(([dx, dy]) => dx || dy)) return rejected(`${a.shape} needs a path longer than one pixel`);
    a.moves = moves;
  }
  return { ...command, args: a, raw: formatDraw(a), source: written };
}

/** Split on spaces and commas outside quotes; a string is the error. */
function tokens(rest: string): string[] | string {
  const out: string[] = [];
  let i = 0;
  for (;;) {
    SEP.lastIndex = i;
    SEP.exec(rest);
    i = SEP.lastIndex;
    if (i >= rest.length) return out;
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(rest);
    if (!m) return 'unterminated quoted string';
    out.push(m[0]);
    i = TOKEN.lastIndex;
  }
}

function isQuotedToken(t: string): boolean {
  return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0];
}

function number(t: string): number | null {
  if (!NUM.test(t)) return null;
  const v = Number(t);
  if (v < -(2 ** 31) || v > 2 ** 31 - 1) return null;
  return roundHalfEven(v);
}

function pairs(nums: number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let j = 0; j + 1 < nums.length; j += 2) out.push([nums[j], nums[j + 1]]);
  return out;
}

function drawText(raw: string, shape: DrawShape): { text: string; error?: undefined } | { error: string } {
  let text = unquote(raw);
  if (shape === 'card' || shape === 'answer') {
    const limit = shape === 'card' ? DRAW_LIMITS.card : DRAW_LIMITS.answer;
    text = text.trim();
    if (!text) return { error: `${shape} needs text` };
    if (charCount(text) > limit) return { error: `${shape} text longer than ${limit} chars` };
    if (!isPrintable(text.replace(/[\n\t]/g, ''))) return { error: `${shape} text has control characters` };
    text = stripLinks(text);
  } else {
    text = collapseSpaces(text);
    const limit = shape === 'text' ? DRAW_LIMITS.text : DRAW_LIMITS.label;
    if (NEEDS_TEXT.has(shape) && !text) return { error: `${shape} needs text` };
    if (charCount(text) > limit || !isPrintable(text)) return { error: `${shape} text must be 1-${limit} printable chars on one line` };
  }
  if (asksForSecret(text)) return { error: `${shape} text asks for a password or code: Flex Pilot never asks for one on screen` };
  return { text };
}

function options(shape: DrawShape, opts: string[]): Partial<DrawArgs> | string {
  const out: Partial<DrawArgs> = {};
  for (const o of opts) {
    const eq = o.indexOf('=');
    const key = (eq === -1 ? o : o.slice(0, eq)).toLowerCase();
    const value = eq === -1 ? '' : o.slice(eq + 1);
    const hasValue = eq !== -1;
    if (o.startsWith('@') || (key === 'id' && hasValue)) {
      const name = o.startsWith('@') ? o.slice(1) : value;
      if (!ID.test(name)) return `bad id '${o}': 1-24 letters, digits, - or _`;
      out.id = name;
    } else if (key === 'keep' && !hasValue) {
      out.keep = true;
    } else if (key === 'straight' && !hasValue && shape === 'arrow') {
      out.straight = true;
    } else if (((key === 'color' || key === 'colour') && hasValue) || (!hasValue && COLORS.has(key))) {
      const c = hasValue ? value : key;
      if (COLORS.has(c.toLowerCase())) out.color = c.toLowerCase();
      else if (HEX.test(c)) {
        if (c.length === 9 && parseInt(c.slice(7), 16) < DRAW_LIMITS.minAlpha) {
          return `color '${c}' is nearly invisible: alpha at least ${DRAW_LIMITS.minAlpha.toString(16)}`;
        }
        out.color = c.toLowerCase();
      } else return `unknown color '${c}': use a name (${DRAW_COLORS.slice(0, 6).join(', ')}...) or #RRGGBB`;
    } else if (key === 'icon' && hasValue && ICONS.has(shape)) {
      if (!ICON.test(value)) return `bad icon '${value}': an SF Symbol name like star.fill`;
      if (REFUSED_ICONS.has(value)) return `icon '${value}' is not allowed: a drawing never wears the system's marks`;
      out.icon = value;
    } else if (key === 'width' && hasValue && WIDTHS.has(shape)) {
      const width = number(value);
      if (width === null || width < 1 || width > DRAW_LIMITS.width) return `width must be 1-${DRAW_LIMITS.width}`;
      out.width = width;
    } else if (key === 'speed' && hasValue && PACED.has(shape)) {
      const name = value.toLowerCase();
      const speed = Object.prototype.hasOwnProperty.call(SPEED_PRESETS, name) ? SPEED_PRESETS[name] : number(value);
      if (speed === null || speed < DRAW_LIMITS.minSpeed || speed > DRAW_LIMITS.maxSpeed) {
        return `speed must be slow, normal, fast or ${DRAW_LIMITS.minSpeed}-${DRAW_LIMITS.maxSpeed}`;
      }
      out.speed = speed;
    } else {
      return `unknown ${shape} option '${o}'`;
    }
  }
  return out;
}
