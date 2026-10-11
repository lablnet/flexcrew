import { describe, expect, it } from 'vitest';
import { percentile, rankOf, rankStats, setScore, summarizeLatency } from '../../../src/services/codeIndex/benchmark/metrics.js';
import { absentNames, askedVariants } from '../../../src/services/codeIndex/benchmark/queryVariants.js';
import { fileSpec, generateProject, importersOf, mutate, relativeSpecifier } from '../../../src/services/codeIndex/benchmark/projectGenerator.js';
import { scaleFailures, scaleMarkdown, type ScaleResult } from '../../../src/services/codeIndex/benchmark/scaleReport.js';

describe('metrics', () => {
  it('takes percentiles by nearest rank', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(percentile([], 50)).toBe(0);
    expect(summarizeLatency([1, 2, 3]).max).toBe(3);
  });
  it('computes recall at k and the mean reciprocal rank', () => {
    const stats = rankStats([1, 2, 0, 7, 12]);
    expect(stats).toMatchObject({ asked: 5, top1: 1, top5: 2, top10: 3 });
    expect(stats.mrr).toBeCloseTo((1 + 0.5 + 0 + 1 / 7 + 1 / 12) / 5, 6);
    expect(rankStats([]).mrr).toBe(0);
  });
  it('ranks by the first match and scores sets', () => {
    expect(rankOf(['a', 'b', 'c'], x => x === 'c')).toBe(3);
    expect(rankOf(['a'], x => x === 'z')).toBe(0);
    expect(setScore(['a', 'b', 'x'], ['a', 'b', 'c'])).toMatchObject({ correct: 2 });
    expect(setScore([], []).precision).toBe(1);
  });
});

describe('query variants', () => {
  it('derives each way of asking from the name', () => {
    const v = askedVariants('parseConfigFile12');
    expect(v.exact).toBe('parseConfigFile12');
    expect(v.words).toContain('parse config file');
    expect(v['other style']).toContain('parse_config_file');
    expect(v.typo).not.toBe(v.exact);
    expect(v.typo!.length).toBe(v.exact!.length);
    expect(askedVariants('run').prefix).toBeUndefined();
  });
  it('makes absent names that are distinct', () => {
    const names = absentNames(50);
    expect(new Set(names).size).toBe(50);
  });
});

describe('project generator', () => {
  it('is reproducible and extends a smaller project', () => {
    expect(generateProject(30)).toEqual(generateProject(30));
    expect(generateProject(40).slice(0, 30)).toEqual(generateProject(30));
    expect(generateProject(30, { seed: 2 })).not.toEqual(generateProject(30));
  });
  it('gives every function and class a name no other file has', () => {
    const project = generateProject(300);
    expect(new Set(project.map(f => f.functionName)).size).toBe(300);
    expect(new Set(project.map(f => f.className)).size).toBe(300);
    expect(new Set(project.map(f => f.path)).size).toBe(300);
  });
  it('imports only earlier files and writes the calls it promises', () => {
    const project = generateProject(200);
    for (const [i, file] of project.entries()) {
      for (const target of file.imports) {
        expect(target).toBeLessThan(i);
        expect(file.source).toContain(project[target]!.functionName + '(');
      }
    }
    expect(project.some(f => f.language === 'python')).toBe(true);
    expect(project.some(f => f.imports.length >= 2)).toBe(true);
  });
  it('knows who imports a file and writes relative specifiers', () => {
    const project = generateProject(100);
    const target = project.findIndex((_, i) => importersOf(project, i).length > 0);
    for (const user of importersOf(project, target)) expect(project[user]!.imports).toContain(target);
    expect(relativeSpecifier('src/core/mod5.ts', 'src/core/mod3.ts')).toBe('./mod3.js');
    expect(relativeSpecifier('src/core/mod5.ts', 'src/net/mod3.ts')).toBe('../net/mod3.js');
  });
  it('mutates a body without touching declarations', () => {
    const project = generateProject(20);
    const edited = mutate(project[5]!, project, 0);
    expect(edited).not.toBe(project[5]!.source);
    expect(edited).toContain(project[5]!.functionName);
    expect(fileSpec(5).functionName).toBe(project[5]!.functionName);
  });
});

const good = (): ScaleResult => ({
  files: 100, symbols: 300,
  cold: { parses: 100, reads: 100, ms: 10, peakRssMb: 100, maxLoopLagMs: 5 },
  unchanged: { parses: 0, reads: 0, ms: 1 }, single: { parses: 1, reads: 1, ms: 1 },
  batch: { parses: 7, reads: 7, ms: 1, changed: 5, added: 2, removed: 1 }, warm: { parses: 0, reads: 0, ms: 1 },
  query: { count: 10, p50: 1, p95: 2, max: 3 }, absentQuery: { count: 5, p50: 10, p95: 20, max: 30 },
  retrieval: { exact: rankStats([1, 1]), lowercase: rankStats([1, 1]), words: rankStats([1, 3]), 'other style': rankStats([2]) },
  negativeFalsePositives: 0, importers: { precision: 1, recall: 1, checked: 10 }, importsResolved: 1,
});

describe('scale gates', () => {
  it('passes a healthy run and ignores times', () => {
    expect(scaleFailures(good())).toEqual([]);
    expect(scaleFailures({ ...good(), cold: { ...good().cold, ms: 1e9 } })).toEqual([]);
  });
  it('fails each broken counter', () => {
    expect(scaleFailures({ ...good(), unchanged: { parses: 3, reads: 3, ms: 1 } }).join()).toMatch(/no change/);
    expect(scaleFailures({ ...good(), single: { parses: 5, reads: 5, ms: 1 } }).join()).toMatch(/one edited file/);
    expect(scaleFailures({ ...good(), warm: { parses: 1, reads: 1, ms: 1 } }).join()).toMatch(/reopening/);
    expect(scaleFailures({ ...good(), retrieval: { exact: rankStats([1, 2]) } }).join()).toMatch(/exact recall/);
    expect(scaleFailures({ ...good(), negativeFalsePositives: 0.2 }).join()).toMatch(/absent/);
    expect(scaleFailures({ ...good(), importsResolved: 0.5 }).join()).toMatch(/imports resolved/);
  });
  it('renders a table with a column per size', () => {
    const text = scaleMarkdown([good(), { ...good(), files: 1000 }], 'SQLite');
    expect(text).toContain('100 files | 1,000 files');
    expect(text).toContain('Cold index');
  });
});
