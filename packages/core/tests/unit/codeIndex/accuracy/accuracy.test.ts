import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { accuracyImprovements, accuracyMarkdown, accuracyRegressions, baselineOf, categoryOfKind, nameLineOf, parseAnnotatedSource, scoreFile, summarizeLanguage, type AccuracyBaseline } from '../../../../src/services/codeIndex/benchmark/accuracy.js';
import type { CodeSymbol } from '../../../../src/services/codeIndex/types.js';
import { BASELINE_FILE, languagesWithoutCorpus, measureCorpus } from './measure.js';

/** A reported symbol whose offsets are worked out from the source, as a parser would report them. */
function reported(source: string, text: string, name: string, kind = 'FunctionDeclaration'): CodeSymbol {
  const start = source.indexOf(text);
  if (start < 0) throw new Error(`"${text}" is not in the source`);
  const lineAt = (offset: number) => source.slice(0, offset).split('\n').length;
  return { id: name, path: 'a', name, qualifiedName: name, kind, signature: '', start, end: start + text.length, line: lineAt(start), endLine: lineAt(start + text.length) };
}

describe('marks in a sample file', () => {
  it('reads names, categories, ends and optional marks, and removes them from the source', () => {
    const { source, expected } = parseAnnotatedSource('const A = 1; //@ variable A end\nfunction run() { //@ function run\n  go();\n} //@end run\n  x: 1, #@ variable x end optional');
    expect(source).toBe('const A = 1;\nfunction run() {\n  go();\n}\n  x: 1,');
    expect(expected).toEqual([
      { name: 'A', category: 'variable', line: 1, alternativeLines: [], endLine: 1, optional: false },
      { name: 'run', category: 'function', line: 2, alternativeLines: [], endLine: 4, optional: false },
      { name: 'x', category: 'variable', line: 5, alternativeLines: [], endLine: 5, optional: true },
    ]);
  });

  it('closes the most recent open declaration of a name, several per line', () => {
    const { expected } = parseAnnotatedSource('class A: #@ class A\n  def a(self): #@ function a\n    pass #@end a A');
    expect(expected.map(item => item.endLine)).toEqual([3, 3]);
  });

  it('attaches an alternative line to the nearest declaration of that name', () => {
    const { expected } = parseAnnotatedSource('run :: Int --@alt run\nrun = 1 --@ function run end');
    expect(expected[0]).toMatchObject({ line: 2, alternativeLines: [1] });
  });

  it('refuses a malformed mark instead of ignoring it', () => {
    expect(() => parseAnnotatedSource('x //@ funtion x')).toThrow('Line 1');
    expect(() => parseAnnotatedSource('x //@ function x maybe')).toThrow('unknown word');
    expect(() => parseAnnotatedSource('} //@end x')).toThrow('closes nothing');
    expect(() => parseAnnotatedSource('x --@alt y')).toThrow('names no declaration');
  });

  it('leaves ordinary comments and code alone', () => {
    const text = 'a = "#{b}" # note\nurl = "http://@host" // @ not a mark';
    expect(parseAnnotatedSource(text)).toEqual({ source: text, expected: [] });
  });
});

describe('scoring one file', () => {
  const annotated = parseAnnotatedSource('@decorated\ndef load(): #@ function load\n    value = 1\n    return value #@end load\nclass User: #@ class User\n    name = "x" #@ variable name end optional\nLIMIT = 3 #@ variable LIMIT end');
  const source = annotated.source;

  it('finds the name line whatever line the declaration starts on', () => {
    expect(nameLineOf(source, reported(source, '@decorated\ndef load():\n    value = 1\n    return value', 'load'))).toBe(2);
    expect(nameLineOf(source, { name: 'absent', start: 0, end: 5, line: 1 })).toBe(1);
  });

  it('counts found, missed, unexpected, wrong kind and wrong end', () => {
    const score = scoreFile(annotated, [
      reported(source, '@decorated\ndef load():\n    value = 1', 'load'),
      reported(source, 'value = 1', 'value', 'VariableDeclaration'),
      reported(source, 'class User:\n    name = "x"', 'User', 'FunctionDeclaration'),
      reported(source, 'name = "x"', 'name', 'VariableDeclaration'),
    ]);
    expect(score).toMatchObject({ required: 3, found: 2, reported: 4, correct: 3, kindCorrect: 2, spanChecked: 2, spanCorrect: 1 });
    expect(score.missed).toEqual(['variable LIMIT:7']);
    expect(score.unexpected).toEqual(['variable value:3']);
    expect(score.wrongKind).toEqual(['User:5 is class, reported function']);
    expect(score.wrongSpan).toEqual(['load:2 ends on 4, reported 3']);
  });

  it('does not count a missing optional declaration as a miss, nor the same declaration twice', () => {
    const limit = reported(source, 'LIMIT = 3', 'LIMIT', 'VariableDeclaration');
    const score = scoreFile(annotated, [limit, limit]);
    expect(score).toMatchObject({ found: 1, correct: 1 });
    expect(score.missed).toEqual(['function load:2', 'class User:5']);
    expect(score.unexpected).toEqual(['variable LIMIT:7']);
  });

  it('maps parser kinds to categories', () => {
    expect(['MethodDeclaration', 'GetAccessor', 'PropertyDeclaration', 'TypeAliasDeclaration', 'Something'].map(categoryOfKind)).toEqual(['function', 'function', 'variable', 'type', 'something']);
  });
});

describe('rates and the baseline', () => {
  const file = { required: 4, found: 3, reported: 6, correct: 3, kindCorrect: 3, spanChecked: 2, spanCorrect: 1, missed: ['function a:1'], unexpected: ['variable b:2'], wrongKind: [], wrongSpan: ['c:3 ends on 4, reported 3'] };
  const language = summarizeLanguage('Go', [file, file]);

  it('adds files up and works out rates', () => {
    expect(language).toMatchObject({ required: 8, found: 6, recall: 0.75, precision: 0.5, kindAccuracy: 1, spanAccuracy: 0.5 });
    expect(summarizeLanguage('Empty', [])).toMatchObject({ recall: 1, precision: 1 });
  });

  it('reports falls below the floor, rises above it and languages without one', () => {
    const baseline: AccuracyBaseline = { Go: { recall: 0.8, precision: 0.4, kindAccuracy: 1, spanAccuracy: 0.5 } };
    expect(accuracyRegressions([language], baseline)).toEqual(['Go: recall fell from 0.8 to 0.75']);
    expect(accuracyImprovements([language], baseline)).toEqual(['Go: precision rose from 0.4 to 0.5']);
    expect(accuracyRegressions([language], {})[0]).toContain('no baseline');
    expect(accuracyRegressions([language], baselineOf([language]))).toEqual([]);
  });

  it('writes a readable report with what was wrong', () => {
    const report = accuracyMarkdown([language]);
    expect(report).toContain('| Go | 6/8 | 75.0% | 6/12 | 50.0% | 100.0% | 50.0% |');
    expect(report).toContain('- Missed: function a:1');
  });
});

describe('extraction accuracy of the real parsers', () => {
  it('has a marked sample file for every cataloged language', () => {
    expect(languagesWithoutCorpus()).toEqual([]);
  });

  it('never falls below the recorded baseline', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as AccuracyBaseline;
    // After a real improvement: pnpm --filter @flexcrew/core run benchmark:code-index:accuracy --update-baseline
    expect(accuracyRegressions(await measureCorpus(), baseline)).toEqual([]);
  }, 60_000);
});
