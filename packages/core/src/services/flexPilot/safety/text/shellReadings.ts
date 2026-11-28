/**
 * How a shell reads typed text, for the deny check only: line continuations,
 * `$IFS`, every reading of `$'...'` (ANSI-C quoting, also the reference's old
 * one), here-documents and quoting. Linear scans over code points, no
 * backtracking, so no input makes them slower than the patterns.
 *
 * Ported from the Flex Pilot reference's safety gate (MIT) at commit 4ddb9ab5.
 * Every function reads the text only; nothing here changes what is typed.
 */

import { compilePattern, isSpaceChar, patternGroup, substitute } from '../../../../utils/regex/patternDialect.js';
import { LINE_BREAKS } from '../typedText.js';

const hex4 = (ch: string): string => `\\u${ch.codePointAt(0)!.toString(16).padStart(4, '0')}`;
/** LINE_BREAKS inside a pattern class. */
export const BREAKS = [...LINE_BREAKS].map(hex4).join('');
/** A backslash before any character that types as Return continues the command. */
export const CONTINUATION = compilePattern(String.raw`\\[${BREAKS}]`, {}, 'g');

// ---------------------------------------------------------------------------
// $'...' as bash reads it (ANSI-C quoting). Linear scans over code points,
// no regular expression: a body is read to its closing quote whatever it
// holds. Indices below count code points, as Python's do.
// ---------------------------------------------------------------------------

const ANSI_C_KEEP = compilePattern(String.raw`\A[\w./-]\Z`);
const ANSI_C_SIMPLE: ReadonlyMap<string, number> = new Map([
  ['a', 7],
  ['b', 8],
  ['e', 27],
  ['E', 27],
  ['f', 12],
  ['n', 10],
  ['r', 13],
  ['t', 9],
  ['v', 11],
  ['\\', 92],
  ["'", 39],
  ['"', 34],
  ['?', 63],
]);
const HEX_DIGITS = new Set('0123456789abcdefABCDEF');
const OCTAL_DIGITS = new Set('01234567');
const ANSI_C_DIGITS: ReadonlyMap<string, number> = new Map([
  ['x', 2],
  ['u', 4],
  ['U', 8],
]);

/** A decoded escape: its code point, or the text bash keeps as written. */
type Escape = number | string;

function digitsEnd(chars: readonly string[], i: number, allowed: ReadonlySet<string>, most: number): number {
  let j = i;
  while (j < chars.length && j - i < most && allowed.has(chars[j])) j++;
  return j;
}

/** The first byte of a code point's UTF-8 form (a lone surrogate reads as 0xED, its WTF-8 lead). */
function firstUtf8Byte(cp: number): number {
  if (cp < 0x80) return cp;
  if (cp < 0x800) return 0xc0 | (cp >> 6);
  if (cp < 0x10000) return 0xe0 | (cp >> 12);
  return 0xf0 | (cp >> 18);
}

/**
 * The escape at `body[i]` (a backslash) in the body of a $'...', and where
 * it ends. Bash takes up to 2 hex digits after \x, 4 after \u, 8 after \U
 * and 3 octal digits (keeping the low 8 bits); \cX is toupper(X) & 0x1F, and
 * \c\ also takes a second backslash right after it; \c at the end of the
 * body and an unknown escape stay as written.
 */
function ansiCEscape(body: readonly string[], i: number): [Escape, number] {
  const c = body[i + 1] ?? '';
  const simple = ANSI_C_SIMPLE.get(c);
  if (simple !== undefined) return [simple, i + 2];
  const width = ANSI_C_DIGITS.get(c);
  if (width !== undefined) {
    const j = digitsEnd(body, i + 2, HEX_DIGITS, width);
    return j > i + 2 ? [parseInt(body.slice(i + 2, j).join(''), 16), j] : [`\\${c}`, i + 2];
  }
  if (OCTAL_DIGITS.has(c)) {
    const j = digitsEnd(body, i + 1, OCTAL_DIGITS, 3);
    return [parseInt(body.slice(i + 1, j).join(''), 8) & 0xff, j];
  }
  if (c === 'c' && i + 2 < body.length) {
    const x = body[i + 2];
    const cp = x.codePointAt(0)!;
    const byte = cp < 0x80 ? x.toUpperCase().codePointAt(0)! : firstUtf8Byte(cp);
    let j = i + 3;
    if (x === '\\' && body[j] === '\\') j++;
    return [byte & 0x1f, j];
  }
  if (!c) return ['\\', i + 1];
  return [`\\${c}`, i + 2];
}

/**
 * A decoded escape, kept only when it is a word character, ".", "/" or "-";
 * anything else reads as "_", since bash keeps the decoded character inside
 * the word. Code 0 is NUL; bash drops a \U escape at 0x80000000 or above.
 */
function ansiCChar(code: number): string {
  if (code === 0) return '\0';
  if (code >= 0x80000000) return '';
  if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '_';
  const ch = String.fromCodePoint(code);
  return ANSI_C_KEEP.test(ch) ? ch : '_';
}

/**
 * What bash puts in the word for the body of a $'...': escapes decoded and,
 * with `cut`, nothing from a NUL on; without `cut` a NUL reads as "_".
 */
function ansiCBody(body: readonly string[], cut: boolean): string {
  let out = '';
  let i = 0;
  while (i < body.length) {
    let piece: string;
    if (body[i] === '\\') {
      const [value, next] = ansiCEscape(body, i);
      i = next;
      piece = typeof value === 'string' ? value : ansiCChar(value);
    } else {
      piece = body[i++];
    }
    if (piece === '\0') {
      if (cut) break;
      piece = '_';
    }
    out += piece;
  }
  return out;
}

/** Where a word starts, so a # there begins a comment (bash's blanks and metacharacters). */
const WORD_START = new Set([' ', '\t', '\n', ';', '&', '|', '(', ')', '<', '>']);
const HEREDOC_WORD_END = new Set([';', '&', '|', '(', ')', '<', '>']);
const ESAC_END = new Set(['', ' ', '\t', '\n', ';', '&', '|', ')']);

interface Heredoc {
  delimiter: string;
  quoted: boolean;
  stripTabs: boolean;
}

/** Every line's [start, end] by its text, and by its text without leading tabs (for `<<-`). */
type LineIndex = [Map<string, Array<[number, number]>>, Map<string, Array<[number, number]>>];

/** The here-document word after `<<` at `t[i]`, and where it ends. */
function heredocWord(t: readonly string[], i: number, limit: number): [Heredoc, number] {
  const stripTabs = i < limit && t[i] === '-';
  if (stripTabs) i++;
  while (i < limit && (t[i] === ' ' || t[i] === '\t')) i++;
  let j = i;
  while (j < limit && !isSpaceChar(t[j]) && !HEREDOC_WORD_END.has(t[j])) j++;
  const word = t.slice(i, j);
  const quoted = word.some((ch) => ch === "'" || ch === '"' || ch === '\\');
  const delimiter = word.filter((ch) => ch !== "'" && ch !== '"' && ch !== '\\').join('');
  return [{ delimiter, quoted, stripTabs }, j];
}

/** One pass over the lines, so finding a delimiter line is a lookup, not a scan. */
function lineIndex(t: readonly string[]): LineIndex {
  const exact = new Map<string, Array<[number, number]>>();
  const tabs = new Map<string, Array<[number, number]>>();
  const add = (map: Map<string, Array<[number, number]>>, key: string, at: [number, number]): void => {
    const list = map.get(key);
    if (list) list.push(at);
    else map.set(key, [at]);
  };
  let i = 0;
  for (;;) {
    let end = i;
    while (end < t.length && t[end] !== '\n') end++;
    const line = t.slice(i, end).join('');
    add(exact, line, [i, end]);
    add(tabs, line.replace(/^\t+/, ''), [i, end]);
    if (end >= t.length) return [exact, tabs];
    i = end + 1;
  }
}

/** The start and end of the delimiter line of a body starting at `i`; both `limit` when none comes first. */
function heredocEnd(lines: LineIndex, i: number, limit: number, doc: Heredoc): [number, number] {
  const found = lines[doc.stripTabs ? 1 : 0].get(doc.delimiter) ?? [];
  let lo = 0;
  let hi = found.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (found[mid][0] < i) lo = mid + 1;
    else hi = mid;
  }
  const hit = found[lo];
  return hit && hit[1] <= limit ? hit : [limit, limit];
}

/** The closing ` of the substitution opened at `t[i]` (only a backslash escapes one). */
function closingBacktick(t: readonly string[], i: number, limit: number): number {
  let j = i + 1;
  while (j < limit && t[j] !== '`') j += t[j] === '\\' ? 2 : 1;
  return Math.min(j, limit);
}

function startsAt(t: readonly string[], i: number, s: string): boolean {
  for (let k = 0; k < s.length; k++) if (t[i + k] !== s[k]) return false;
  return true;
}

function indexOfIn(t: readonly string[], ch: string, from: number, limit: number): number {
  for (let k = from; k < limit; k++) if (t[k] === ch) return k;
  return -1;
}

/**
 * One context of `bashReading`: a command (the text, $(...) or `...`, with
 * `closer` ")" or "`"), arithmetic, "...", ${...} or a here-document body.
 * `depth` counts ( to the closer, `limit` is where it ends, `after` where the
 * text goes on, `cases` counts open `case` words.
 */
interface Context {
  kind: 'cmd' | 'ar' | 'dq' | 'par' | 'hd';
  closer: '' | ')' | '`';
  depth: number;
  limit: number;
  after: number;
  cases: number;
}

const context = (kind: Context['kind'], closer: Context['closer'], limit: number, after: number): Context => ({
  kind,
  closer,
  depth: 0,
  limit,
  after,
  cases: 0,
});

/**
 * `ansiCStrings` following bash's quoting: $'...' decoded only where bash
 * decodes it. A stack of contexts keeps it linear (no recursion). Inside
 * "...", ${...} and an unquoted here-document, bash parses $(...), `...` and
 * ${...} again, so "$($'\x72'm -rf /)" runs rm; $'...' itself is decoded in
 * a command, in arithmetic and in ${...}, not in "..." or a here-document.
 * '...' and a quoted here-document are read as written.
 */
function bashReading(text: string, cut: boolean): string {
  const t = Array.from(text);
  const n = t.length;
  const out: string[] = [];
  const slice = (from: number, to: number): string => t.slice(from, to).join('');
  const stack: Context[] = [context('cmd', '', n, n)];
  const pending: Heredoc[] = [];
  let lines: LineIndex | undefined;
  let i = 0;
  for (;;) {
    while (stack.length > 1 && i >= stack[stack.length - 1].limit) {
      const done = stack.pop()!;
      if (i < done.after) {
        out.push(slice(i, done.after));
        i = done.after;
      }
    }
    if (i >= n) break;
    const ctx = stack[stack.length - 1];
    const { kind, closer, limit } = ctx;
    const c = t[i];
    if (c === '\\') {
      const end = Math.min(i + 2, limit);
      out.push(slice(i, end));
      i = end;
      continue;
    }
    if (c === '`') {
      const close = closingBacktick(t, i, limit);
      stack.push(context('cmd', '`', close, Math.min(close + 1, limit)));
      out.push(c);
      i++;
      continue;
    }
    if (c === '$' && i + 1 < limit) {
      const nxt = t[i + 1];
      if (nxt === '$') {
        out.push('$$');
        i += 2;
        continue;
      }
      if (nxt === '(' && startsAt(t, i, '$((')) {
        stack.push(context('ar', '', limit, limit));
        out.push('$((');
        i += 3;
        continue;
      }
      if (nxt === '(') {
        stack.push(context('cmd', ')', limit, limit));
        out.push('$(');
        i += 2;
        continue;
      }
      if (nxt === '{') {
        stack.push(context('par', '', limit, limit));
        out.push('${');
        i += 2;
        continue;
      }
      if (nxt === "'" && (kind === 'cmd' || kind === 'ar' || kind === 'par')) {
        let j = i + 2;
        while (j < limit && t[j] !== "'") j += t[j] === '\\' ? 2 : 1;
        if (j >= limit) {
          out.push(slice(i, limit));
          i = limit;
          continue;
        }
        out.push(ansiCBody(t.slice(i + 2, j), cut));
        i = j + 1;
        continue;
      }
      if (nxt === '"' && (kind === 'cmd' || kind === 'par')) {
        i++; // the $ of $"..." goes: the string reads like "..."
        continue;
      }
    }
    if (kind === 'dq') {
      if (c === '"') stack.pop();
    } else if (kind === 'par') {
      if (c === '}') {
        stack.pop(); // bash ends ${...} at the first }: a bare { does not nest
      } else if (c === '"') {
        stack.push(context('dq', '', limit, limit));
      } else if (c === "'") {
        // Paired even inside "${...}" (bash 5.2: "${x:-'}'}" is '}').
        const q = indexOfIn(t, "'", i + 1, limit);
        const j = q < 0 ? limit : q + 1;
        out.push(slice(i, j));
        i = j;
        continue;
      }
    } else if (kind === 'ar') {
      if (c === '(') {
        ctx.depth++;
      } else if (c === ')' && ctx.depth) {
        ctx.depth--;
      } else if (c === ')') {
        stack.pop();
        const end = startsAt(t, i, '))') ? i + 2 : i + 1;
        out.push(slice(i, end));
        i = end;
        continue;
      }
    } else if (kind === 'cmd') {
      if (c === "'") {
        const q = indexOfIn(t, "'", i + 1, limit);
        const j = q < 0 ? limit : q + 1;
        out.push(slice(i, j));
        i = j;
        continue;
      }
      const word = i === 0 || WORD_START.has(t[i - 1]);
      if (c === '"') {
        stack.push(context('dq', '', limit, limit));
      } else if (c === '(' && startsAt(t, i, '((') && word) {
        stack.push(context('ar', '', limit, limit));
        out.push('((');
        i += 2;
        continue;
      } else if (c === '(' && closer === ')') {
        ctx.depth++;
      } else if (c === ')' && closer === ')' && ctx.depth) {
        ctx.depth--;
      } else if (c === ')' && closer === ')' && !ctx.cases) {
        stack.pop();
      } else if (word && startsAt(t, i, 'case') && i + 4 < n && isSpaceChar(t[i + 4])) {
        ctx.cases++;
      } else if (word && startsAt(t, i, 'esac') && ESAC_END.has(t[i + 4] ?? '')) {
        ctx.cases = Math.max(ctx.cases - 1, 0);
      } else if (c === '#' && word) {
        let j = i;
        while (j < limit && !LINE_BREAKS.has(t[j])) j++;
        out.push(slice(i, j));
        i = j;
        continue;
      } else if (c === '<' && startsAt(t, i, '<<') && !startsAt(t, i, '<<<')) {
        const [doc, j] = heredocWord(t, i + 2, limit);
        if (doc.delimiter) pending.push(doc);
        out.push(slice(i, j));
        i = j;
        continue;
      } else if (c === '\n' && pending.length) {
        out.push(c);
        i++;
        const doc = pending.shift()!;
        lines ??= lineIndex(t);
        const [bodyEnd, lineEnd] = heredocEnd(lines, i, limit, doc);
        if (doc.quoted) {
          out.push(slice(i, lineEnd));
          i = lineEnd;
        } else {
          stack.push(context('hd', '', bodyEnd, lineEnd));
        }
        continue;
      }
    }
    out.push(c);
    i++;
  }
  return out.join('');
}

/**
 * Every $'...' replaced with what bash puts in the word, and $"..." read like
 * "...". With `quotes`, only where bash decodes one (`bashReading`); without,
 * every $' starts one. With `cut`, a NUL drops the rest of its string.
 */
export function ansiCStrings(text: string, quotes = true, cut = true): string {
  if (quotes) return bashReading(text, cut);
  const t = Array.from(text);
  const n = t.length;
  let out = '';
  let i = 0;
  while (i < n) {
    const c = t[i];
    const nxt = c === '$' && i + 1 < n ? t[i + 1] : '';
    if (nxt === '"') {
      i++; // the $ of $"..." goes: the string reads like "..."
      continue;
    }
    if (nxt !== "'") {
      out += c;
      i++;
      continue;
    }
    let j = i + 2;
    while (j < n && t[j] !== "'") j += t[j] === '\\' ? 2 : 1;
    if (j >= n) {
      out += t.slice(i).join('');
      break;
    }
    out += ansiCBody(t.slice(i + 2, j), cut);
    i = j + 1;
  }
  return out;
}

// The reference's reading of $'...' before its #340, kept as it was: \xHH and
// octal escapes in a body of word characters, ".", "/" and "-", cut at a NUL.
// normalizeForDeny checks it with the others, so the gate is never laxer.
const ANSI_C_V1 = compilePattern(String.raw`\$'((?:[\w./-]|\\x[0-9a-fA-F]{1,2}+|\\[0-7]{1,3}+)*+)'`, {}, 'g');
const ANSI_C_V1_ESCAPE = compilePattern(String.raw`\\x([0-9a-fA-F]{1,2})|\\([0-7]{1,3})`, {}, 'g');

function ansiCV1Char(m: RegExpExecArray): string {
  const hexDigits = patternGroup(m, 1);
  const ch = String.fromCodePoint(hexDigits ? parseInt(hexDigits, 16) : parseInt(patternGroup(m, 2)!, 8));
  return ch === '\0' || ANSI_C_KEEP.test(ch) ? ch : '_';
}

/** The reference's $'...' reading before #340 (see ANSI_C_V1). */
export function ansiCStringsV1(text: string): string {
  return substitute(ANSI_C_V1, text, (m) => substitute(ANSI_C_V1_ESCAPE, patternGroup(m, 1)!, ansiCV1Char).split('\0', 1)[0]);
}

const ASCII_ALNUM = /^[A-Za-z0-9]$/;
const SPELLING_ESCAPES = new Set('xuU01234567');

/**
 * Whether a $'...' anywhere in the text (also inside quotes) has a \x, \u,
 * \U or octal escape that decodes to an ASCII letter or digit, as in
 * $'\x73'udo. Escapes for quotes, punctuation, whitespace and colours do
 * not count. Linear: each character is read once.
 */
export function ansiCSpellsCommand(text: string): boolean {
  const t = Array.from(text);
  const n = t.length;
  const find = (from: number): number => {
    for (let k = from; k + 1 < n; k++) if (t[k] === '$' && t[k + 1] === "'") return k;
    return -1;
  };
  let i = find(0);
  while (i >= 0) {
    let j = i + 2;
    while (j < n && t[j] !== "'") {
      if (t[j] !== '\\') {
        j++;
        continue;
      }
      if (j + 1 < n && SPELLING_ESCAPES.has(t[j + 1])) {
        const [value, next] = ansiCEscape(t, j);
        j = next;
        if (typeof value === 'number' && value < 0x80 && ASCII_ALNUM.test(String.fromCharCode(value))) return true;
      } else {
        j += 2;
      }
    }
    i = find(Math.max(j - 1, i + 2));
  }
  return false;
}

/** textRules asks before text with such an escape (`ansiCSpellsCommand`). */
export const ESCAPED_REASON = 'types text spelled in escape codes';

// ---------------------------------------------------------------------------
// Normalizing for the deny check.
// ---------------------------------------------------------------------------

/** normalizeForDeny joins its readings with this: a line break ends each command and ";" keeps \s from spanning two. */
export const READINGS_SEP = '\n;\n';

const IFS = compilePattern(String.raw`\$\{IFS\}|\$IFS`, {}, 'g');
const BACKSLASH_NEWLINE = compilePattern(String.raw`\\\r?\n`, {}, 'g');
const BACKSLASH_CRLF = compilePattern(String.raw`\\\r\n`, {}, 'g');
// The reference writes this `(['"])([\w./-]*)\1`; the class holds no quote, so
// one alternative per quote finds the same matches without a backreference.
const QUOTED_WORD = compilePattern(String.raw`'([\w./-]*)'|"([\w./-]*)"`, {}, 'g');
const ESCAPED_ALNUM = compilePattern(String.raw`\\(?=[A-Za-z0-9])`, {}, 'g');

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/**
 * The text as the shell reads it after a backslash before a line break: both
 * gone, the lines joined with nothing between them (`su\` Return `do` is
 * `sudo`). Any character that types as Return counts, and so does CR LF.
 */
export function joinContinuations(text: string): string {
  return text.replace(BACKSLASH_CRLF, '').replace(CONTINUATION, '');
}

/**
 * Undo shell obfuscation for the deny check only: `$IFS`, line
 * continuations (read as a space), every reading of `$'...'` (the reference's
 * old one, and bash's with and without its quoting and NUL cut, joined with
 * READINGS_SEP so another reading can only add a deny), quotes around a bare
 * word, and a backslash before a letter or digit.
 */
export function normalizeForDeny(text: string): string {
  const out = text.replace(IFS, ' ').replace(BACKSLASH_NEWLINE, ' ');
  const readings = unique([
    ansiCStringsV1(out),
    ansiCStrings(out, true, true),
    ansiCStrings(out, true, false),
    ansiCStrings(out, false, true),
    ansiCStrings(out, false, false),
  ]);
  const done = readings.map((r) =>
    substitute(QUOTED_WORD, r, (m) => patternGroup(m, 1) ?? patternGroup(m, 2) ?? '').replace(ESCAPED_ALNUM, ''),
  );
  return unique(done).join(READINGS_SEP);
}
