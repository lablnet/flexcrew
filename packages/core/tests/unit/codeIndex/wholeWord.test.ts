import { describe, expect, it } from 'vitest';
import { wholeWordPattern } from '../../../src/services/codeIndex/search/wholeWord.js';
import { collectDeclarations, selectTargets } from '../../../src/services/codeIndex/benchmark/retrievalTargets.js';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('wholeWordPattern', () => {
  it('matches only the whole word', () => {
    const word = wholeWordPattern('run');
    expect(word.test('run()')).toBe(true);
    expect(word.test('rerun()')).toBe(false);
    expect(word.test('run_all')).toBe(false);
    expect(word.test('$run')).toBe(false);
  });

  it('treats a name as text, never as pattern syntax', () => {
    expect(wholeWordPattern('a.c').test('abc')).toBe(false);
    expect(wholeWordPattern('a.c').test('a.c')).toBe(true);
    expect(() => wholeWordPattern('(((')).not.toThrow();
  });

  it('keeps the flags given and always unicode', () => {
    expect(wholeWordPattern('x', 'g').flags).toBe('gu');
    expect('x x'.replace(wholeWordPattern('x', 'gu'), 'y')).toBe('y y');
  });
});

describe('collectDeclarations', () => {
  it('counts a same-named member or script as another place the name is declared', () => {
    const root = mkdtempSync(join(tmpdir(), 'flexcrew-targets-'));
    try {
      mkdirSync(join(root, 'src'));
      writeFileSync(join(root, 'src', 'only.ts'), 'export function loneliness() {}\nexport function sharedName() {}\n');
      writeFileSync(join(root, 'src', 'other.ts'), 'export class Holder { sharedName() {} }\n');
      writeFileSync(join(root, 'src', 'script.mjs'), 'export function loneliness() {}\n');
      const { unique, ambiguous } = selectTargets(collectDeclarations(root, () => false));
      expect(unique.map(target => target.name)).toEqual(['Holder']);
      expect(ambiguous.map(item => item.name).sort()).toEqual(['loneliness', 'sharedName']);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});
