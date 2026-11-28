/**
 * Python `re` patterns (on `str`) run with Python's semantics on JavaScript's
 * RegExp engine, so a pattern ported from Python can stay as written.
 *
 * Both engines backtrack, but they read characters and some syntax
 * differently. The translator rewrites each difference explicitly:
 *
 * - `\w` is Python's `str.isalnum()` plus `_` (letters and numbers of every
 *   script, never combining marks), `\s` is `str.isspace()` (which holds
 *   U+001C..U+001F and U+0085 and not U+FEFF), `\d` is a decimal digit of
 *   any script, and `\b` is a boundary of that `\w`.
 * - Possessive quantifiers (`*+`, `++`, `?+`, `{m,n}+`) and atomic groups
 *   (`(?>X)`) become `(?=(?<name>X))\k<name>`: a lookahead never gives back
 *   what it matched, and the backreference consumes exactly that.
 * - `^` and `$` are spelled out: under MULTILINE Python ends lines only at
 *   `\n` (JavaScript's `m` also at `\r`, U+2028 and U+2029), and without it
 *   Python's `$` also matches before a final `\n`. `\A` and `\Z` are the
 *   ends of the text.
 * - IGNORECASE never uses JavaScript's `i`: each ASCII letter becomes the
 *   class of what Python folds onto it (`i` also matches U+0130 and U+0131,
 *   `k` the Kelvin sign, `s` the long s). A non-ASCII cased letter under
 *   IGNORECASE is refused rather than guessed.
 * - VERBOSE drops whitespace and comments outside classes.
 * - Literal `{`, `}`, `]` and escaped punctuation are written so the `u` flag
 *   accepts them.
 *
 * Capturing group n is the named group `gn` (`patternGroup`), because the
 * groups the translator adds also take numbers. Backreferences, inline flags
 * and named groups are refused with an error at compile time, so a construct
 * the translator does not know fails the first test that loads the pattern
 * instead of matching something else.
 */

export interface PatternFlags {
  /** `re.IGNORECASE` */
  ignoreCase?: boolean;
  /** `re.MULTILINE` */
  multiline?: boolean;
  /** `re.VERBOSE` */
  verbose?: boolean;
  /** `re.DOTALL` */
  dotAll?: boolean;
}

/** Python's `\w` (`str.isalnum()` or `_`) as the body of a JavaScript `u` class. */
export const WORD_CLASS = String.raw`\p{L}\p{N}_`;

/** Python's `\s` (`str.isspace()`) as the body of a JavaScript `u` class. */
export const SPACE_CLASS = String.raw`\t-\r\x1c-\x20\x85\xa0  -     　`;

const DIGIT_CLASS = String.raw`\p{Nd}`;
const WORD = `[${WORD_CLASS}]`;
const NOT_WORD = `[^${WORD_CLASS}]`;
const START = String.raw`(?<![\s\S])`;
const END = String.raw`(?![\s\S])`;
const BOUNDARY = `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`;
const NOT_BOUNDARY = `(?:(?<=${WORD})(?=${WORD})|(?<!${WORD})(?!${WORD}))`;

const SPACE_TEST = new RegExp(`^[${SPACE_CLASS}]$`, 'u');

/** `ch.isspace()` for one character, as Python reads it. */
export function isSpaceChar(ch: string): boolean {
  return SPACE_TEST.test(ch);
}

/** What Python's IGNORECASE adds to an ASCII letter beyond its other case. */
const FOLD_EXTRA: Readonly<Record<string, readonly number[]>> = { i: [0x130, 0x131], k: [0x212a], s: [0x17f] };

/** sre_parse's VERBOSE whitespace. */
const VERBOSE_SPACE = new Set([' ', '\t', '\n', '\r', '\v', '\f']);
const SIMPLE_ESCAPES: Readonly<Record<string, number>> = { a: 7, f: 12, n: 10, r: 13, t: 9, v: 11 };
const JS_SYNTAX = new Set('^$\\.*+?()[]{}|/'.split(''));
const CLASS_SPECIAL = new Set('\\]-[^'.split(''));
const HEX = /^[0-9a-fA-F]+$/;
/** Python's `\xhh`, `\uhhhh` and `\Uhhhhhhhh`: exactly this many hex digits. */
const HEX_WIDTH: Readonly<Record<string, number>> = { x: 2, u: 4, U: 8 };

type ClassItem = { kind: 'char'; cp: number } | { kind: 'range'; lo: number; hi: number } | { kind: 'set'; body: string };

const isAsciiLetter = (cp: number): boolean => (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122);
const isCased = (ch: string): boolean => ch.toLowerCase() !== ch || ch.toUpperCase() !== ch;
const hex = (cp: number): string => `\\u{${cp.toString(16)}}`;

/** A code point as written in a JavaScript `u` pattern, outside (`inClass` false) or inside a class. */
function jsChar(cp: number, inClass: boolean): string {
  const ch = String.fromCodePoint(cp);
  if (cp < 0x20 || cp > 0x7e) return hex(cp);
  if (inClass ? CLASS_SPECIAL.has(ch) : JS_SYNTAX.has(ch)) return `\\${ch}`;
  return ch;
}

/** The code points Python's IGNORECASE matches for an ASCII letter. */
function letterFolds(cp: number): number[] {
  const lower = String.fromCodePoint(cp).toLowerCase();
  return [lower.toUpperCase().codePointAt(0)!, lower.codePointAt(0)!, ...(FOLD_EXTRA[lower] ?? [])];
}

class PatternTranslator {
  private readonly chars: string[];
  private i = 0;
  private captures = 0;
  private atomics = 0;
  private lookbehinds = 0;

  constructor(
    private readonly source: string,
    private readonly flags: PatternFlags,
  ) {
    this.chars = Array.from(source);
  }

  translate(): string {
    const out = this.alternation();
    if (this.i < this.chars.length) this.fail(`unbalanced ")"`);
    return out;
  }

  private fail(message: string): never {
    throw new Error(`compilePattern: ${message} at ${this.i} in ${JSON.stringify(this.source)}`);
  }

  private peek(offset = 0): string | undefined {
    return this.chars[this.i + offset];
  }

  private next(): string {
    const ch = this.chars[this.i++];
    if (ch === undefined) this.fail('pattern ends early');
    return ch;
  }

  private alternation(): string {
    const parts = [this.sequence()];
    while (this.peek() === '|') {
      this.i++;
      parts.push(this.sequence());
    }
    return parts.join('|');
  }

  /** Skips VERBOSE whitespace and comments. */
  private skipVerbose(): void {
    if (!this.flags.verbose) return;
    for (;;) {
      const ch = this.peek();
      if (ch !== undefined && VERBOSE_SPACE.has(ch)) this.i++;
      else if (ch === '#') while (this.peek() !== undefined && this.peek() !== '\n') this.i++;
      else return;
    }
  }

  private sequence(): string {
    let out = '';
    for (;;) {
      this.skipVerbose();
      const ch = this.peek();
      if (ch === undefined || ch === '|' || ch === ')') return out;
      const atom = this.atom();
      this.skipVerbose();
      const quantifier = this.quantifier();
      if (!quantifier) out += atom;
      else if (quantifier.possessive) out += this.atomic(atom + quantifier.text);
      else out += atom + quantifier.text;
    }
  }

  /** `(?=(?<aN>X))\k<aN>`: X matched once, never given back. */
  private atomic(body: string): string {
    if (this.lookbehinds > 0) this.fail('possessive or atomic inside a lookbehind');
    const name = `a${++this.atomics}`;
    return `(?=(?<${name}>${body}))\\k<${name}>`;
  }

  private quantifier(): { text: string; possessive: boolean } | null {
    const ch = this.peek();
    let text: string;
    if (ch === '*' || ch === '+' || ch === '?') {
      this.i++;
      text = ch;
    } else if (ch === '{') {
      const m = /^\{(\d*)(?:(,)(\d*))?\}/.exec(this.chars.slice(this.i, this.i + 24).join(''));
      if (!m || m[0] === '{}') return null;
      this.i += m[0].length;
      const lo = m[1] || '0';
      text = m[2] ? `{${lo},${m[3]}}` : `{${lo}}`;
    } else {
      return null;
    }
    if (this.peek() === '?') {
      this.i++;
      return { text: `${text}?`, possessive: false };
    }
    if (this.peek() === '+') {
      this.i++;
      return { text, possessive: true };
    }
    return { text, possessive: false };
  }

  private atom(): string {
    const ch = this.next();
    switch (ch) {
      case '(':
        return this.group();
      case '[':
        return this.characterClass();
      case '\\':
        return this.escape();
      case '.':
        return this.flags.dotAll ? String.raw`[\s\S]` : String.raw`[^\n]`;
      case '^':
        return this.flags.multiline ? `(?:${START}|(?<=\\n))` : START;
      case '$':
        return this.flags.multiline ? `(?=\\n|${END})` : `(?=\\n?${END})`;
      default:
        return this.literal(ch.codePointAt(0)!);
    }
  }

  private group(): string {
    if (this.peek() !== '?') {
      const name = `g${++this.captures}`;
      return `(?<${name}>${this.closeGroup()})`;
    }
    this.i++;
    const kind = this.next();
    if (kind === ':' || kind === '=' || kind === '!') return `(?${kind}${this.closeGroup()})`;
    if (kind === '>') return this.atomic(this.closeGroup());
    if (kind === '#') {
      while (this.next() !== ')');
      return '';
    }
    if (kind === '<' && (this.peek() === '=' || this.peek() === '!')) {
      const sign = this.next();
      this.lookbehinds++;
      const body = this.closeGroup();
      this.lookbehinds--;
      return `(?<${sign}${body})`;
    }
    return this.fail(`unsupported group (?${kind}`);
  }

  private closeGroup(): string {
    const body = this.alternation();
    if (this.next() !== ')') this.fail('missing ")"');
    return body;
  }

  /** A literal code point, folded under IGNORECASE. */
  private literal(cp: number): string {
    if (this.flags.ignoreCase) {
      if (isAsciiLetter(cp)) return `[${letterFolds(cp).map((c) => jsChar(c, true)).join('')}]`;
      if (isCased(String.fromCodePoint(cp))) this.fail(`non-ASCII letter under IGNORECASE`);
    }
    return jsChar(cp, false);
  }

  private escape(): string {
    const ch = this.next();
    switch (ch) {
      case 'w':
        return WORD;
      case 'W':
        return NOT_WORD;
      case 's':
        return `[${SPACE_CLASS}]`;
      case 'S':
        return `[^${SPACE_CLASS}]`;
      case 'd':
        return `[${DIGIT_CLASS}]`;
      case 'D':
        return `[^${DIGIT_CLASS}]`;
      case 'b':
        return BOUNDARY;
      case 'B':
        return NOT_BOUNDARY;
      case 'A':
        return START;
      case 'Z':
        return END;
      default:
        return this.literal(this.escapedCodePoint(ch));
    }
  }

  /** The code point of a character escape after `\` (shared by patterns and classes). */
  private escapedCodePoint(ch: string): number {
    if (ch in SIMPLE_ESCAPES) return SIMPLE_ESCAPES[ch];
    const width = HEX_WIDTH[ch];
    if (width) {
      const digits = this.chars.slice(this.i, this.i + width).join('');
      if (digits.length !== width || !HEX.test(digits)) this.fail(`bad \\${ch} escape`);
      this.i += digits.length;
      const cp = parseInt(digits, 16);
      if (cp > 0x10ffff) this.fail('escape beyond Unicode');
      return cp;
    }
    if (ch === '0') {
      let digits = '0';
      while (digits.length < 3 && /[0-7]/.test(this.peek() ?? '')) digits += this.next();
      return parseInt(digits, 8);
    }
    if (/[1-9]/.test(ch)) return this.fail('backreferences are not translated');
    if (/[A-Za-z]/.test(ch)) return this.fail(`unsupported escape \\${ch}`);
    return ch.codePointAt(0)!;
  }

  private characterClass(): string {
    const items: ClassItem[] = [];
    let negated = false;
    if (this.peek() === '^') {
      this.i++;
      negated = true;
    }
    for (;;) {
      const ch = this.next();
      if (ch === ']' && items.length > 0) break;
      const first = this.classAtom(ch);
      if (this.peek() === '-') {
        this.i++;
        const after = this.next();
        if (after === ']') {
          items.push(first, { kind: 'char', cp: 45 });
          break;
        }
        const last = this.classAtom(after);
        if (first.kind !== 'char' || last.kind !== 'char') this.fail('bad class range');
        if (last.cp < first.cp) this.fail('reversed class range');
        items.push({ kind: 'range', lo: first.cp, hi: last.cp });
      } else {
        items.push(first);
      }
    }
    const body = items.map((item) => this.classItem(item)).join('');
    return `[${negated ? '^' : ''}${body}]`;
  }

  private classAtom(ch: string): ClassItem {
    if (ch !== '\\') return { kind: 'char', cp: ch.codePointAt(0)! };
    const e = this.next();
    if (e === 'w') return { kind: 'set', body: WORD_CLASS };
    if (e === 's') return { kind: 'set', body: SPACE_CLASS };
    if (e === 'd') return { kind: 'set', body: DIGIT_CLASS };
    if (e === 'b') return { kind: 'char', cp: 8 };
    if (e === 'W' || e === 'S' || e === 'D') return this.fail(`\\${e} inside a class is not translated`);
    return { kind: 'char', cp: this.escapedCodePoint(e) };
  }

  /** One class item as JavaScript class text, with Python's IGNORECASE folds. */
  private classItem(item: ClassItem): string {
    if (item.kind === 'set') return item.body;
    const lo = item.kind === 'char' ? item.cp : item.lo;
    const hi = item.kind === 'char' ? item.cp : item.hi;
    let text = lo === hi ? jsChar(lo, true) : `${jsChar(lo, true)}-${jsChar(hi, true)}`;
    if (!this.flags.ignoreCase) return text;
    if (hi >= 0x80) {
      // Each non-ASCII code point would need its own fold; only uncased single ones are safe.
      if (lo !== hi || isCased(String.fromCodePoint(lo))) this.fail('non-ASCII class item under IGNORECASE');
      return text;
    }
    for (let cp = lo; cp <= hi; cp++) {
      if (isAsciiLetter(cp)) text += letterFolds(cp).map((c) => jsChar(c, true)).join('');
    }
    return text;
  }
}

/** The JavaScript source (for the `u` flag) of a Python `re` pattern. */
export function translatePattern(source: string, flags: PatternFlags = {}): string {
  return new PatternTranslator(source, flags).translate();
}

/**
 * `re.compile(source, flags)` as a JavaScript RegExp. `jsFlags` may add `g`
 * or `y` for scanning; the `u` flag is always set and `i`/`m`/`s` never are.
 */
export function compilePattern(source: string, flags: PatternFlags = {}, jsFlags: '' | 'g' | 'y' = ''): RegExp {
  return new RegExp(translatePattern(source, flags), `u${jsFlags}`);
}

/** Python's `match.group(n)` for a pattern compiled by `compilePattern` (undefined when it did not take part). */
export function patternGroup(match: RegExpExecArray | RegExpMatchArray, n: number): string | undefined {
  return match.groups?.[`g${n}`];
}

/**
 * `pattern.sub(replace, text)` with a function, for a global RegExp from
 * `compilePattern(..., 'g')`. As in Python 3.7+, an empty match right after a
 * previous match is replaced too. Unlike `String.prototype.replace`, the
 * replacement gets the match itself (read groups with `patternGroup`) and `$`
 * in what it returns has no special meaning.
 */
export function substitute(pattern: RegExp, text: string, replace: (match: RegExpExecArray) => string): string {
  if (!pattern.global) throw new Error('substitute needs a global pattern');
  let out = '';
  let last = 0;
  pattern.lastIndex = 0; // matchAll starts where the pattern's lastIndex points
  for (const match of text.matchAll(pattern)) {
    out += text.slice(last, match.index) + replace(match);
    last = match.index + match[0].length;
  }
  return out + text.slice(last);
}
