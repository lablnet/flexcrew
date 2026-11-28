import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SPACE_CLASS,
  WORD_CLASS,
  isSpaceChar,
  patternGroup,
  compilePattern,
  substitute,
  translatePattern,
} from '../../../../src/utils/regex/patternDialect.js';

/** Python 3.13's own tables, recorded by the reference gate's generator. */
const reference = JSON.parse(
  readFileSync(new URL('../../flexPilot/fixtures/pilot-gate-texts.json', import.meta.url), 'utf8'),
) as { classes: { word: [number, number][]; space: [number, number][] }; fold: Record<string, [number, number][]> };

const members = (ranges: [number, number][]): Set<number> => {
  const out = new Set<number>();
  for (const [a, b] of ranges) for (let cp = a; cp <= b; cp++) out.add(cp);
  return out;
};
const isSurrogate = (cp: number): boolean => cp >= 0xd800 && cp <= 0xdfff;
const full = (source: string, flags = {}): RegExp => compilePattern(String.raw`\A(?:` + source + String.raw`)\Z`, flags);

describe('compilePattern: character classes as Python reads them', () => {
  it('\\s is exactly str.isspace()', () => {
    const want = members(reference.classes.space);
    const s = full(String.raw`\s`);
    for (let cp = 0; cp < 0x110000; cp++) {
      if (isSurrogate(cp)) continue;
      const ch = String.fromCodePoint(cp);
      if (s.test(ch) !== want.has(cp) || isSpaceChar(ch) !== want.has(cp)) throw new Error(`\\s differs at U+${cp.toString(16)}`);
    }
    expect(isSpaceChar('\x1c')).toBe(true);
    expect(isSpaceChar('\x85')).toBe(true);
    expect(isSpaceChar('﻿')).toBe(false);
  });

  it('\\w is Python 3.13\'s, plus only letters and numbers assigned after its Unicode version', () => {
    const want = members(reference.classes.word);
    const w = full(String.raw`\w`);
    const newer = /^[\p{L}\p{N}]$/u;
    let added = 0;
    for (let cp = 0; cp < 0x110000; cp++) {
      if (isSurrogate(cp)) continue;
      const got = w.test(String.fromCodePoint(cp));
      if (got === want.has(cp)) continue;
      // Node's Unicode tables are newer than the reference's 15.1: a code point may only be added, never dropped.
      if (!got || !newer.test(String.fromCodePoint(cp))) throw new Error(`\\w differs at U+${cp.toString(16)}`);
      added++;
    }
    expect(added).toBeLessThan(20_000);
  });

  it('never counts combining marks as word characters', () => {
    expect(compilePattern(String.raw`\bsudo\b`).test('sudó')).toBe(true);
    expect(compilePattern(String.raw`\bsudo\b`).test('sudoé')).toBe(false);
    expect(compilePattern(String.raw`\bsudo\b`).test('²sudo')).toBe(false);
  });

  it('folds each letter under IGNORECASE as Python does (U+0130, U+0131, long s, Kelvin)', () => {
    for (const [source, ranges] of Object.entries(reference.fold)) {
      const want = members(ranges);
      const re = full(source, { ignoreCase: true });
      for (let cp = 0; cp < 0x10000; cp++) {
        if (isSurrogate(cp)) continue;
        if (re.test(String.fromCodePoint(cp)) !== want.has(cp)) throw new Error(`${source} differs at U+${cp.toString(16)}`);
      }
    }
    expect(Object.keys(reference.fold)).toContain('[a-z]');
  });

  it('keeps a trailing hyphen literal after the folded letters', () => {
    const re = full('[a-z-]', { ignoreCase: true });
    for (const yes of ['-', 'a', 'Z', 'İ', 'ı', 'K']) expect(re.test(yes)).toBe(true);
    for (const no of ['/', '.', '0', '~', '@', '\xad']) expect(re.test(no)).toBe(false);
    expect(translatePattern(String.raw`[\w./-]`)).toBe(`[${WORD_CLASS}./\\-]`);
    expect(translatePattern(String.raw`\s`)).toBe(`[${SPACE_CLASS}]`);
  });
});

describe('compilePattern: syntax', () => {
  it('makes possessive quantifiers and atomic groups give nothing back', () => {
    expect(compilePattern('a*+a').test('aaa')).toBe(false);
    expect(compilePattern('a*a').test('aaa')).toBe(true);
    expect(compilePattern('x{1,2}+x').test('xx')).toBe(false);
    expect(compilePattern('x{1,2}+x').test('xxx')).toBe(true);
    expect(compilePattern('^(?:ab|a)?+b').test('ab')).toBe(false);
    expect(compilePattern('^(?:ab|a)?b').test('ab')).toBe(true);
    expect(compilePattern('(?>a|ab)c').test('abc')).toBe(false);
    expect(compilePattern('(?:a|ab)c').test('abc')).toBe(true);
  });

  it('ends lines only at \\n under MULTILINE and allows a final \\n before $ without it', () => {
    const start = compilePattern('^b', { multiline: true });
    expect(start.test('a\nb')).toBe(true);
    expect(start.test('a\rb')).toBe(false);
    expect(start.test('a b')).toBe(false);
    const end = compilePattern('a$', { multiline: true });
    expect(end.test('a\nb')).toBe(true);
    expect(end.test('a\rb')).toBe(false);
    expect(compilePattern('^b').test('a\nb')).toBe(false);
    expect(compilePattern('a$').test('a\n')).toBe(true);
    expect(compilePattern('a$').test('a\n\n')).toBe(false);
    expect(compilePattern(String.raw`a\Z`).test('a\n')).toBe(false);
    expect(compilePattern(String.raw`\Ab`).test('a\nb')).toBe(false);
  });

  it('drops VERBOSE whitespace and comments outside classes only', () => {
    const re = compilePattern('a b # comment\n [ ]c', { verbose: true });
    expect(re.test('ab c')).toBe(true);
    expect(re.test('abc')).toBe(false);
  });

  it('accepts what Python reads as literals', () => {
    expect(compilePattern(String.raw`\"\#\-\'`).test(`"#-'`)).toBe(true);
    expect(compilePattern('a{').test('a{')).toBe(true);
    expect(compilePattern('a{x}').test('a{x}')).toBe(true);
    expect(compilePattern('}]').test('}]')).toBe(true);
    expect(compilePattern('[]a]').test(']')).toBe(true);
    expect(compilePattern('^x{,2}$').test('xx')).toBe(true);
    expect(compilePattern('^x{,2}$').test('xxx')).toBe(false);
    expect(compilePattern(String.raw`\x41é\U0001F600`).test('Aé😀')).toBe(true);
    expect(compilePattern('.').test('\n')).toBe(false);
    expect(compilePattern('.', { dotAll: true }).test('\n')).toBe(true);
  });

  it('numbers capturing groups as Python does, after the groups it adds', () => {
    const m = compilePattern(String.raw`(a)*+(b)(?:(c)|d)`).exec('aabd')!;
    expect([patternGroup(m, 1), patternGroup(m, 2), patternGroup(m, 3)]).toEqual(['a', 'b', undefined]);
  });

  it('refuses what it does not translate', () => {
    expect(() => compilePattern(String.raw`(a)\1`)).toThrow(/backreference/);
    expect(() => compilePattern('(?i)a')).toThrow(/unsupported group/);
    expect(() => compilePattern('(?P<n>a)')).toThrow(/unsupported group/);
    expect(() => compilePattern('é', { ignoreCase: true })).toThrow(/IGNORECASE/);
    expect(() => compilePattern(String.raw`\q`)).toThrow(/escape/);
    expect(() => compilePattern('(?<=a*+)b')).toThrow(/lookbehind/);
    expect(() => compilePattern('(a')).toThrow();
  });
});

describe('substitute', () => {
  it('replaces with a function and treats $ in the result as text', () => {
    const re = compilePattern(String.raw`(\w)-`, {}, 'g');
    expect(substitute(re, 'a-b-c', (m) => `$${patternGroup(m, 1)}$&`)).toBe('$a$&$b$&c');
    expect(() => substitute(compilePattern('a'), 'a', () => '')).toThrow(/global/);
  });
});
