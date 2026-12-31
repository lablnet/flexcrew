import { afterEach, describe, expect, it } from 'vitest';
import { SymbolSearchAdapter } from '../../../src/tools/search/adapters/filename.js';
import { generateProject } from '../../../src/services/codeIndex/benchmark/projectGenerator.js';
import { measureSearcher } from '../../../src/services/codeIndex/benchmark/retrievalRun.js';
import { retrievalFailures, retrievalMarkdown, type RetrievalComparison } from '../../../src/services/codeIndex/benchmark/retrievalReport.js';
import { rankStats } from '../../../src/services/codeIndex/benchmark/metrics.js';
import { sample, selectTargets } from '../../../src/services/codeIndex/benchmark/retrievalTargets.js';
import { cleanupKits, kit, realParser } from './kit.js';

afterEach(cleanupKits);

describe('retrieval benchmark', () => {
  it('scores both searchers within the same ten-result budget', async () => {
    const target = { name: 'loadSession', path: 'session.ts' };
    const paths = Array.from({ length: 10 }, (_, i) => `other${i}.ts`);
    const report = await measureSearcher([target], [], async () => [...paths, target.path], 0);
    expect(report.variants.exact!.stats).toMatchObject({ top10: 0, mrr: 0 });
  });

  it('scores the index and the regex search against the files a generated project declares', async () => {
    const k = kit({ parse: realParser() });
    const project = generateProject(60).filter(file => file.language === 'typescript');
    for (const file of project) k.write(file.path, file.source, 3600);
    await k.service.refresh();
    const targets = project.slice(0, 10).map(file => ({ name: file.functionName, path: file.path }));
    const index = await measureSearcher(targets, [], async query => (await k.service.search(query, 10)).map(symbol => symbol.path), 10);
    const adapter = new SymbolSearchAdapter();
    const baseline = await measureSearcher(targets, [], async query => (await adapter.search(query, k.root, '*', 100, false, k.workspace)).map(result => result.path), 10);
    // The index finds the file whatever the style; the regex search only a substring of the name.
    expect(index.variants.exact!.stats.top1).toBe(targets.length);
    expect(index.variants.words!.stats.top10).toBe(index.variants.words!.stats.asked);
    expect(baseline.variants.words?.stats.top10 ?? 0).toBe(0);
    expect(baseline.variants.exact!.stats.top10).toBeGreaterThan(0);
    expect(index.falsePositives).toBe(0);
    const comparison: RetrievalComparison = { repository: 'generated', targets: 10, baselineTargets: 10, ambiguousNames: 0, index, pairedIndex: index, baseline };
    expect(retrievalMarkdown(comparison)).toContain('words');
  }, 60_000);

  it('gates a weak index and passes a strong one', () => {
    const lat = { count: 1, p50: 1, p95: 1, max: 1 };
    const row = (ranks: number[]) => ({ stats: rankStats(ranks), latency: { count: ranks.length, p50: 1, p95: 2, max: 3 } });
    const strong = { variants: { exact: row([1, 1, 1]), lowercase: row([1, 1, 1]), words: row([1, 2, 1]), 'other style': row([1, 1, 2]), prefix: row([1, 3, 2]), inside: row([2, 1, 4]) }, falsePositives: 0, ambiguousRecall: 1, latency: lat, absentLatency: lat };
    const weak = { variants: { exact: row([1, 1, 1]), lowercase: row([1, 1, 1]), words: row([0, 0, 0]), 'other style': row([0, 0, 0]), prefix: row([1, 1, 1]), inside: row([1, 1, 1]) }, falsePositives: 0, ambiguousRecall: 1, latency: lat, absentLatency: lat };
    const base = { variants: { exact: row([1, 1, 1]), lowercase: row([1, 1, 1]), words: row([0, 0, 0]), 'other style': row([0, 0, 0]), prefix: row([5, 6, 7]), inside: row([5, 6, 7]) }, falsePositives: 0, ambiguousRecall: 1, latency: lat, absentLatency: lat };
    const comparison = (index: typeof strong): RetrievalComparison => ({ repository: 'x', targets: 3, baselineTargets: 3, ambiguousNames: 0, index, pairedIndex: index, baseline: base });
    expect(retrievalFailures(comparison(strong))).toEqual([]);
    expect(retrievalFailures(comparison(weak)).join('\n')).toMatch(/words recall@10/);
    // Worse than the search it replaces is a failure even when the numbers look fine alone.
    expect(retrievalFailures({ ...comparison(strong), baseline: { ...base, variants: { ...base.variants, prefix: row([1, 1, 1]) } } }).join('\n')).toMatch(/prefix: the index/);
    expect(retrievalFailures(comparison({ ...strong, falsePositives: 0.3 })).join('\n')).toMatch(/absent names/);
    // The full sample can be harder than the baseline subset without a ranking regression on shared queries.
    const easier = { ...base, variants: { ...base.variants, inside: row([1, 1, 1]) } };
    const paired = { ...strong, variants: { ...strong.variants, inside: row([1, 1, 1]) } };
    const matched = { ...comparison(strong), pairedIndex: paired, baseline: easier };
    expect(retrievalFailures(matched)).toEqual([]);
    expect(retrievalMarkdown(matched)).toContain('Index (paired)');
    // A regression on those same queries still fails even if the full sample looks strong.
    expect(retrievalFailures({ ...matched, pairedIndex: strong }).join('\n')).toMatch(/inside: the index/);
    expect(retrievalFailures({ ...matched, index: weak }).join('\n')).toMatch(/words recall@10/);

    // Twenty substring queries are too few to distinguish a small rank shift from sample noise.
    // Retain the strict whole-name gate and reject a material loss even on the partial sample.
    const repeat = (count: number, rank: number) => Array<number>(count).fill(rank);
    const regexInside = row([...repeat(15, 1), ...repeat(3, 2), 3, 0]);
    const indexInside = row([...repeat(14, 1), ...repeat(4, 2), 10, 10]);
    const partial = {
      ...matched,
      baselineTargets: 20,
      pairedIndex: { ...paired, variants: { ...paired.variants, inside: indexInside } },
      baseline: { ...easier, variants: { ...easier.variants, inside: regexInside } },
    };
    expect(retrievalFailures(partial)).toEqual([]);
    const worse = row([...repeat(12, 1), ...repeat(8, 3)]);
    expect(retrievalFailures({ ...partial, pairedIndex: { ...partial.pairedIndex, variants: { ...partial.pairedIndex.variants, inside: worse } } }).join('\n')).toMatch(/inside: the index/);
    expect(retrievalFailures({ ...partial, pairedIndex: { ...partial.pairedIndex, variants: { ...partial.pairedIndex.variants, exact: indexInside } }, baseline: { ...partial.baseline, variants: { ...partial.baseline.variants, exact: regexInside } } }).join('\n')).toMatch(/exact: the index/);
    // The same gap over a larger paired sample must still fail the original 0.02 margin.
    const largeRegex = row([...repeat(75, 1), ...repeat(15, 2), ...repeat(5, 3), ...repeat(5, 0)]);
    const largeIndex = row([...repeat(70, 1), ...repeat(20, 2), ...repeat(10, 10)]);
    expect(retrievalFailures({ ...partial, baselineTargets: 100, pairedIndex: { ...partial.pairedIndex, variants: { ...partial.pairedIndex.variants, inside: largeIndex } }, baseline: { ...partial.baseline, variants: { ...partial.baseline.variants, inside: largeRegex } } }).join('\n')).toMatch(/inside: the index/);
  });
});

describe('retrieval targets', () => {
  it('keeps names with one answer and names that need several, and drops names that collide in another style', () => {
    const declarations = new Map<string, Set<string>>([
      ['parseConfig', new Set(['a.ts'])], ['parse_config', new Set(['b.ts'])],
      ['loadSession', new Set(['c.ts'])],
      ['createStore', new Set(['d.ts', 'e.ts'])],
      ['everywhere', new Set(['1.ts', '2.ts', '3.ts', '4.ts', '5.ts', '6.ts'])],
    ]);
    const { unique, ambiguous } = selectTargets(declarations);
    expect(unique).toEqual([{ name: 'loadSession', path: 'c.ts' }]);
    expect(ambiguous).toEqual([{ name: 'createStore', paths: ['d.ts', 'e.ts'] }]);
  });
  it('samples the same items for the same seed', () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    expect(sample(items, 10, 1)).toEqual(sample(items, 10, 1));
    expect(sample(items, 10, 1)).not.toEqual(sample(items, 10, 2));
    // Uniform: over many seeds, every item is about equally likely to be picked first.
    const firsts = new Array(10).fill(0);
    for (let seed = 1; seed <= 4000; seed++) firsts[sample([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 1, seed)[0]!]++;
    for (const count of firsts) expect(count).toBeGreaterThan(300);
    expect(sample(items, 50, 3).slice().sort((a, b) => a - b)).toEqual(items);
  });
});
