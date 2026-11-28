/**
 * One planner line -> a typed command, a rejection, or null (prose).
 *
 * The grammar matches the reference Freefall grammar so planners and recorded
 * lines carry over unchanged:
 *
 *     move X Y            click X Y [left|right|middle] [xN]     double X Y
 *     drag X1 Y1 X2 Y2    scroll X Y DX DY                        type "text"
 *     press KEY[+KEY]     hold KEY | release KEY | release all    wait MS
 *     hold mouse [button] | release mouse
 *     inspect X Y W H     copy X Y W H      say "..."   done "..."   note "..."
 *     task add "..." | task activate ID | task done ID
 *     point "instruction"  (hand one pointer step to a pointer backend)
 *     open "Safari" | open "https://..."
 *     press #N | click #N | type #N "text" | focus #N   (element table ids)
 *     point X Y ["label"] | point #N ["label"]          (Guide: show, never act)
 *
 * Coordinates are screenshot pixels. The parser is lenient with what models
 * write (bullets, numbering, backticks, commas, `click(10, 20)`, smart
 * quotes) and strict with values: bounds, sizes and lengths are checked here
 * so nothing downstream sees an out-of-range command. Every string argument is
 * still untrusted model output.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import { drawShapeOf, parseDrawLine } from './draw.js';
import { elementName } from './elements.js';
import { MODIFIER_KEYS, normalizeKey, parseCombo } from './keys.js';
import { openTargetError } from './links.js';
import {
  collapseSpaces,
  hasUnterminatedQuote,
  isPrintable,
  charCount,
  isQuoted,
  quote,
  roundHalfEven,
  startsUpperCase,
  straightenQuotes,
  unquote,
} from './text.js';
import type {
  MouseButton,
  ParsedLine,
  PilotCommand,
  PilotCommandBody,
  PilotElementTable,
  RejectedLine,
  TextVerb,
} from './types.js';
import { GRAMMAR_LIMITS, LINE_VERBS, STRING_VERBS, VERB_ALIASES } from './verbs.js';

export interface ParseLineOptions {
  /** Frame width in pixels; with `height`, points must fall inside it. */
  width?: number;
  height?: number;
  /** Position of this line among the plan's commands. */
  index?: number;
  /** Element table the model was shown; without it element lines are refused. */
  elements?: PilotElementTable;
  /** Platform the keys go to (Windows reads Delete as forward delete). */
  platform?: DesktopPlatform;
}

const PREFIX = /^\s*(?:[-*•>]+\s*|\d+[.)]\s+|`+)?/u;
const CALL_FORM = /^([A-Za-z_]+)\((.*)\)\s*;?$/u;
/** Python's `\b` after an ASCII verb: the next character is not a word character. */
const VERB_LINE = /^([A-Za-z_]+)(?![\p{L}\p{N}\p{M}_])(.*)$/u;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
const STARTS_NUMBER = /^-?\d+(?:\.\d+)?/;
const ELEMENT_REF = /^#(\d{1,6})(?![\p{L}\p{N}\p{M}_])(.*)$/su;
const POINT_XY = /^(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)(.*)$/su;
const MOUSE_BUTTONS: ReadonlySet<string> = new Set(['left', 'right', 'middle']);
const RIGHT_CLICK_ALIASES: ReadonlySet<string> = new Set(['rightclick', 'right_click']);

/** Strip list markers, backticks and call syntax so a line reads `verb args`. */
export function cleanLine(line: string): string {
  let s = straightenQuotes(line).trim();
  s = s.replace(PREFIX, '');
  s = s.replace(/`+$/u, '').trim();
  return s.replace(CALL_FORM, '$1 $2');
}

/** The first `count` tokens as integers (half to even), or null. */
function numbers(tokens: string[], count: number): number[] | null {
  if (tokens.length < count) return null;
  const out: number[] = [];
  for (const token of tokens.slice(0, count)) {
    if (!NUMBER.test(token)) return null;
    const value = Number(token);
    if (!Number.isFinite(value) || value < -(2 ** 31) || value > GRAMMAR_LIMITS.maxCoordinate) return null;
    out.push(roundHalfEven(value));
  }
  return out;
}

/** An optional quoted label: "" when absent, null when not one short quoted string. */
function optionalLabel(tail: string): string | null {
  let s = tail.trim();
  if (s.startsWith(':')) s = s.slice(1).trim();
  if (!s) return '';
  if (!isQuoted(s)) return null;
  const label = collapseSpaces(unquote(s));
  return charCount(label) <= GRAMMAR_LIMITS.maxLabelChars && isPrintable(label) ? label : null;
}

interface LineContext {
  raw: string;
  index: number;
  options: ParseLineOptions;
}

function reject(ctx: LineContext, reason: string): RejectedLine {
  return { kind: 'rejected', raw: ctx.raw, reason, index: ctx.index };
}

function accept(ctx: LineContext, body: PilotCommandBody, raw = ctx.raw): PilotCommand {
  const source = raw !== ctx.raw ? ctx.raw : undefined;
  return { ...body, kind: 'command', raw, index: ctx.index, ...(source ? { source } : {}) } as PilotCommand;
}

function inBounds(ctx: LineContext, x: number, y: number): boolean {
  const { width, height } = ctx.options;
  if (width === undefined || height === undefined) return x >= 0 && y >= 0;
  return x >= 0 && x < width && y >= 0 && y < height;
}

/** Parse one line. Returns null for blank lines, comments and prose. */
export function parseLine(line: string, options: ParseLineOptions = {}): ParsedLine | null {
  const s = cleanLine(line);
  if (!s || s.startsWith('#') || s.startsWith('//')) return null;
  const match = VERB_LINE.exec(s);
  if (!match) return null;
  const verbWord = match[1];
  const verbRaw = verbWord.toLowerCase();
  const rest = match[2].trim();
  const ctx: LineContext = { raw: s, index: options.index ?? 0, options };
  const prose = startsUpperCase(verbWord);
  const drawing = parseDrawing(ctx, verbWord, rest);
  if (drawing !== undefined) return drawing;
  const verb = Object.prototype.hasOwnProperty.call(VERB_ALIASES, verbRaw) ? VERB_ALIASES[verbRaw] : verbRaw;
  if (!LINE_VERBS.has(verb)) return null;

  if (verb === 'focus' || (['press', 'click', 'type', 'point'].includes(verb) && rest.startsWith('#'))) {
    return parseElementLine(ctx, verb, verbRaw, prose, rest);
  }
  if (verb === 'point' && STARTS_NUMBER.test(rest)) return parsePointAt(ctx, rest);
  if (STRING_VERBS.has(verb)) return parseTextLine(ctx, verb as TextVerb, prose, rest);

  const tokens = rest.split(/[\s,]+/u).filter(Boolean);
  const startsWithNumber = tokens.length > 0 && STARTS_NUMBER.test(tokens[0]);
  switch (verb) {
    case 'move':
    case 'double': {
      const xy = numbers(tokens, 2);
      if (!xy) return startsWithNumber ? reject(ctx, `${verb} needs X Y`) : null;
      if (!inBounds(ctx, xy[0], xy[1])) return reject(ctx, `point ${xy[0]},${xy[1]} outside screenshot`);
      return accept(ctx, { verb, args: { x: xy[0], y: xy[1] } });
    }
    case 'click':
      return parseClick(ctx, verbRaw, tokens, startsWithNumber);
    case 'drag': {
      const v = numbers(tokens, 4);
      if (!v) return reject(ctx, 'drag needs X1 Y1 X2 Y2');
      if (!inBounds(ctx, v[0], v[1]) || !inBounds(ctx, v[2], v[3])) return reject(ctx, 'drag point outside screenshot');
      return accept(ctx, { verb: 'drag', args: { x1: v[0], y1: v[1], x2: v[2], y2: v[3] } });
    }
    case 'scroll': {
      const v = numbers(tokens, 4);
      if (!v) return reject(ctx, 'scroll needs X Y DX DY');
      if (!inBounds(ctx, v[0], v[1])) return reject(ctx, 'scroll point outside screenshot');
      return accept(ctx, { verb: 'scroll', args: { x: v[0], y: v[1], dx: v[2], dy: v[3] } });
    }
    case 'inspect': {
      const v = numbers(tokens, 4);
      if (!v) return reject(ctx, 'inspect needs X Y W H');
      if (v[2] <= 0 || v[3] <= 0) return reject(ctx, 'inspect needs positive W H');
      return accept(ctx, { verb: 'inspect', args: { x: v[0], y: v[1], w: v[2], h: v[3] } });
    }
    case 'copy': {
      const v = numbers(tokens, 4);
      const min = GRAMMAR_LIMITS.minCopyPx;
      if (!v) return reject(ctx, 'copy needs X Y W H');
      if (v[2] < min || v[3] < min) return reject(ctx, `copy needs W and H of at least ${min}`);
      if (!inBounds(ctx, v[0], v[1])) return reject(ctx, 'copy region starts outside screenshot');
      return accept(ctx, { verb: 'copy', args: { x: v[0], y: v[1], w: v[2], h: v[3] } });
    }
    case 'press': {
      if (tokens.length === 0) return reject(ctx, 'press needs KEY[+KEY]');
      const keys = parseCombo(rest.includes('+') ? rest.replace(/ /g, '') : tokens[0], options.platform);
      return keys ? accept(ctx, { verb: 'press', args: { keys } }) : reject(ctx, `unknown key in '${rest}'`);
    }
    case 'hold':
    case 'release':
      return parseHoldRelease(ctx, verb, tokens);
    case 'wait': {
      const v = numbers(tokens, 1);
      if (!v) return reject(ctx, 'wait needs MS');
      if (v[0] < 0 || v[0] > GRAMMAR_LIMITS.maxWaitMs) return reject(ctx, `wait must be 0-${GRAMMAR_LIMITS.maxWaitMs} ms`);
      return accept(ctx, { verb: 'wait', args: { ms: v[0] } });
    }
    case 'task':
      return parseTask(ctx, rest);
    default:
      return null;
  }
}

/**
 * A draw line (`box 1 1 5 5`, or with the `ink ` prefix `ink box 1 1 5 5`),
 * or undefined when the line does not start with a drawing word.
 */
function parseDrawing(ctx: LineContext, verbWord: string, rest: string): ParsedLine | null | undefined {
  const { width, height, elements } = ctx.options;
  const drawCtx = { raw: ctx.raw, index: ctx.index, verbWord, width, height, elements };
  if (verbWord.toLowerCase() === 'ink') {
    const sub = VERB_LINE.exec(rest);
    const shape = sub ? drawShapeOf(sub[1]) : null;
    if (!sub || !shape) return startsUpperCase(verbWord) ? null : reject(ctx, 'ink needs a shape: box, circle, arrow, line, pen, clear...');
    return parseDrawLine(shape, sub[2].trim(), drawCtx);
  }
  const shape = drawShapeOf(verbWord);
  return shape ? parseDrawLine(shape, rest, drawCtx) : undefined;
}

function parseClick(ctx: LineContext, verbRaw: string, tokens: string[], startsWithNumber: boolean): ParsedLine | null {
  const xy = numbers(tokens, 2);
  if (!xy) return startsWithNumber ? reject(ctx, 'click needs X Y') : null;
  if (!inBounds(ctx, xy[0], xy[1])) return reject(ctx, `point ${xy[0]},${xy[1]} outside screenshot`);
  let button: MouseButton = RIGHT_CLICK_ALIASES.has(verbRaw) ? 'right' : 'left';
  let count = 1;
  for (const token of tokens.slice(2)) {
    const option = token.toLowerCase();
    if (MOUSE_BUTTONS.has(option)) button = option as MouseButton;
    else if (/^x[1-3]$/.test(option)) count = Number(option.slice(1));
    else return reject(ctx, `unknown click option '${token}'`);
  }
  return accept(ctx, { verb: 'click', args: { x: xy[0], y: xy[1], button, count } });
}

function parseHoldRelease(ctx: LineContext, verb: 'hold' | 'release', tokens: string[]): ParsedLine {
  if (tokens.length === 0) return reject(ctx, `${verb} needs KEY`);
  if (tokens[0].toLowerCase() === 'mouse') {
    const button = tokens.length > 1 ? tokens[1].toLowerCase() : 'left';
    if (!MOUSE_BUTTONS.has(button)) return reject(ctx, `unknown mouse button '${tokens[1]}'`);
    return accept(ctx, { verb, args: { key: 'mouse', button: button as MouseButton, modifier: false } });
  }
  const key = normalizeKey(tokens[0], ctx.options.platform);
  if (key === null) {
    if (verb === 'release' && tokens[0].toLowerCase() === 'all') return accept(ctx, { verb, args: { key: 'all' } });
    return reject(ctx, `unknown key '${tokens[0]}'`);
  }
  return accept(ctx, { verb, args: { key, modifier: MODIFIER_KEYS.has(key) } });
}

function parseTask(ctx: LineContext, rest: string): ParsedLine {
  const space = rest.indexOf(' ');
  const sub = (space === -1 ? rest : rest.slice(0, space)).toLowerCase();
  const tail = space === -1 ? '' : rest.slice(space + 1);
  if (sub === 'add') {
    if (hasUnterminatedQuote(tail)) return reject(ctx, 'unterminated quoted string');
    const text = unquote(tail);
    return text ? accept(ctx, { verb: 'task', args: { op: 'add', text } }) : reject(ctx, 'task add needs text');
  }
  if (sub === 'activate' || sub === 'done') {
    const id = tail.trim().replace(/^"+|"+$/g, '');
    // The reference accepts 18 digits; ids past a safe integer cannot be compared exactly here.
    if (!/^[0-9]{1,18}$/.test(id) || !Number.isSafeInteger(Number(id))) return reject(ctx, `task ${sub} needs a numeric ID`);
    return accept(ctx, { verb: 'task', args: { op: sub, id: Number(id) } });
  }
  return reject(ctx, 'task needs add|activate|done');
}

function parsePointAt(ctx: LineContext, rest: string): ParsedLine {
  const m = POINT_XY.exec(rest);
  const xy = m ? numbers([m[1], m[2]], 2) : null;
  if (!m || !xy) return reject(ctx, 'point needs X Y: point X Y "label"');
  if (!inBounds(ctx, xy[0], xy[1])) return reject(ctx, `point ${xy[0]},${xy[1]} outside screenshot`);
  const label = optionalLabel(m[3]);
  if (label === null) return reject(ctx, 'point X Y takes an optional quoted label: point X Y "label"');
  return accept(ctx, { verb: 'point_at', args: { x: xy[0], y: xy[1], label } });
}

function parseTextLine(ctx: LineContext, verb: TextVerb, prose: boolean, rest: string): ParsedLine | null {
  // "Type the query into..." is prose, not a command.
  if (!isQuoted(rest) && prose) return null;
  const body = rest.startsWith(':') ? rest.slice(1).trim() : rest;
  if (hasUnterminatedQuote(body)) return reject(ctx, 'unterminated quoted string');
  const text = unquote(body);
  const limits = GRAMMAR_LIMITS;
  if (verb === 'type') {
    if (!text) return reject(ctx, 'type needs text');
    if (charCount(text) > limits.maxTypeChars) return reject(ctx, `type text longer than ${limits.maxTypeChars} chars`);
  }
  if (verb === 'point' && !(text.trim() && charCount(text) <= limits.maxPointChars && isPrintable(text))) {
    return reject(ctx, `point needs one short instruction (1-${limits.maxPointChars} printable chars)`);
  }
  if (verb === 'open') {
    if (!(text.trim() && charCount(text) <= limits.maxOpenChars && isPrintable(text))) {
      return reject(ctx, `open needs an app, folder or link (1-${limits.maxOpenChars} printable chars)`);
    }
    const error = openTargetError(text);
    if (error) return reject(ctx, error);
  }
  return accept(ctx, { verb, args: { text } });
}

/** `press #N`, `click #N`, `type #N "text"`, `focus #N`, `point #N "label"`. */
function parseElementLine(ctx: LineContext, verb: string, verbRaw: string, prose: boolean, rest: string): ParsedLine | null {
  const m = ELEMENT_REF.exec(rest);
  if (!m) return prose ? null : reject(ctx, `${verb} needs #N (an element id from the table)`);
  const id = Number(m[1]);
  let tail = m[2].trim();
  if (id < 1 || id > GRAMMAR_LIMITS.maxElementId) return reject(ctx, `no element #${id} in the table`);

  let kind: 'el_point' | 'el_press' | 'el_focus' | 'el_type';
  let label: string | null = null;
  let text: string | null = null;
  if (verb === 'point') {
    label = optionalLabel(tail);
    if (label === null) return reject(ctx, 'point #N takes an optional quoted label: point #N "label"');
    kind = 'el_point';
  } else if (verb === 'press' || verb === 'click') {
    if (RIGHT_CLICK_ALIASES.has(verbRaw) || tail) {
      return reject(ctx, 'press #N takes no options; use coordinates for right or multiple clicks');
    }
    kind = 'el_press';
  } else if (verb === 'focus') {
    if (tail) return reject(ctx, 'focus #N takes no options');
    kind = 'el_focus';
  } else {
    if (tail.startsWith(':')) tail = tail.slice(1).trim();
    if (!isQuoted(tail)) return reject(ctx, 'type #N needs quoted text: type #N "text"');
    text = unquote(tail);
    if (!text) return reject(ctx, 'type needs text');
    if (charCount(text) > GRAMMAR_LIMITS.maxTypeChars) return reject(ctx, `type text longer than ${GRAMMAR_LIMITS.maxTypeChars} chars`);
    kind = 'el_type';
  }

  const table = ctx.options.elements;
  if (!table) return reject(ctx, 'no element table this turn; use coordinates');
  const element = table.get(id);
  if (!element || typeof element !== 'object') return reject(ctx, `no element #${id} in the table`);
  if ((kind === 'el_press' || kind === 'el_type') && element.enabled === false) {
    return reject(ctx, `element #${id} is disabled`);
  }
  const base = { el: id, element, ...(table.table !== undefined ? { table: table.table } : {}) };
  switch (kind) {
    case 'el_point': {
      const shown = label || elementName(element).slice(0, GRAMMAR_LIMITS.maxLabelChars);
      return accept(ctx, { verb: kind, args: { ...base, label: shown } }, `point #${id}` + (label ? ` ${quote(label)}` : ''));
    }
    case 'el_type':
      return accept(ctx, { verb: kind, args: { ...base, text: text ?? '' } }, `type #${id} ${quote(text ?? '')}`);
    case 'el_focus':
      return accept(ctx, { verb: kind, args: base }, `focus #${id}`);
    default:
      return accept(ctx, { verb: kind, args: base }, `press #${id}`);
  }
}
