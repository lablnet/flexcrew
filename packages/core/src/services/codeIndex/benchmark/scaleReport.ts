import type { LatencySummary, RankStats } from './metrics.js';
import type { QueryVariant } from './queryVariants.js';

/** What one phase of a scale run did: the counters are deterministic, the times are not. */
export interface PhaseCounters { parses: number; reads: number; ms: number }

export interface ScaleResult {
  files: number;
  symbols: number;
  cold: PhaseCounters & { dbBytes?: number; peakRssMb: number; maxLoopLagMs: number };
  unchanged: PhaseCounters;
  /** One file edited and refreshed by path. */
  single: PhaseCounters;
  /** A share of the files edited, a few added and a few deleted, then one refresh. */
  batch: PhaseCounters & { changed: number; added: number; removed: number };
  /** Opening the index again over files that did not change. */
  warm: PhaseCounters;
  query: LatencySummary;
  /** Searches for a name that is nowhere: an empty answer makes the index look at the whole folder once more before saying so. */
  absentQuery: LatencySummary;
  retrieval: Partial<Record<QueryVariant | 'negative', RankStats>>;
  /** Share of asked-for absent names that returned something. */
  negativeFalsePositives: number;
  importers: { precision: number; recall: number; checked: number };
  /** Share of the project's relative imports that resolved to a file. */
  importsResolved: number;
}

/** Gates that hold at any size. They count work, never time, so a slow CI machine cannot fail them. */
export function scaleFailures(result: ScaleResult): string[] {
  const failures: string[] = [];
  const need = (ok: boolean, message: string) => { if (!ok) failures.push(message); };
  need(result.cold.parses === result.files, `cold index parsed ${result.cold.parses} of ${result.files} files`);
  need(result.cold.reads === result.files, `cold index read ${result.cold.reads} of ${result.files} files`);
  need(result.unchanged.parses === 0 && result.unchanged.reads === 0, `a refresh with no change parsed ${result.unchanged.parses} and read ${result.unchanged.reads} files`);
  need(result.single.parses === 1 && result.single.reads === 1, `one edited file cost ${result.single.parses} parses and ${result.single.reads} reads`);
  need(result.batch.parses === result.batch.changed + result.batch.added, `a batch of ${result.batch.changed} edits and ${result.batch.added} new files cost ${result.batch.parses} parses`);
  need(result.warm.parses === 0 && result.warm.reads === 0, `reopening the index parsed ${result.warm.parses} and read ${result.warm.reads} files`);
  for (const variant of ['exact', 'lowercase'] as const) {
    const stats = result.retrieval[variant];
    need(!stats || stats.top1 / stats.asked >= 0.99, `${variant} recall@1 is ${stats ? (stats.top1 / stats.asked).toFixed(3) : 'n/a'}`);
  }
  for (const variant of ['words', 'other style'] as const) {
    const stats = result.retrieval[variant];
    need(!stats || stats.top10 / stats.asked >= 0.95, `${variant} recall@10 is ${stats ? (stats.top10 / stats.asked).toFixed(3) : 'n/a'}`);
  }
  need(result.negativeFalsePositives <= 0.02, `${(result.negativeFalsePositives * 100).toFixed(1)}% of absent names returned a result`);
  need(result.importers.precision >= 0.99 && result.importers.recall >= 0.99, `importers precision ${result.importers.precision.toFixed(3)} recall ${result.importers.recall.toFixed(3)}`);
  need(result.importsResolved >= 0.99, `only ${(result.importsResolved * 100).toFixed(1)}% of relative imports resolved`);
  return failures;
}

const fixed = (value: number, digits = 1) => value.toFixed(digits);

/** One markdown table across sizes. */
export function scaleMarkdown(results: readonly ScaleResult[], store: string): string {
  const rows = (label: string, cell: (r: ScaleResult) => string) => `| ${label} | ${results.map(cell).join(' | ')} |`;
  const head = `| | ${results.map(r => `${r.files.toLocaleString('en-US')} files`).join(' | ')} |`;
  const rule = `|---|${results.map(() => '---:').join('|')}|`;
  const rate = (stats: RankStats | undefined, key: 'top1' | 'top10') => (stats ? fixed((stats[key] / stats.asked) * 100) + '%' : '–');
  return [
    `## Code index at scale (${store})`, '', head, rule,
    rows('Symbols', r => r.symbols.toLocaleString('en-US')),
    rows('Cold index: time (s)', r => fixed(r.cold.ms / 1000)),
    rows('Cold index: files parsed / read', r => `${r.cold.parses} / ${r.cold.reads}`),
    rows('Cold index: peak memory (MB)', r => fixed(r.cold.peakRssMb, 0)),
    rows('Cold index: longest main-thread stall (ms)', r => fixed(r.cold.maxLoopLagMs, 0)),
    rows('Database size (MB)', r => (r.cold.dbBytes === undefined ? '–' : fixed(r.cold.dbBytes / 1048576))),
    rows('Refresh, nothing changed: time (ms) / parsed / read', r => `${fixed(r.unchanged.ms, 0)} / ${r.unchanged.parses} / ${r.unchanged.reads}`),
    rows('One edited file: time (ms) / parsed / read', r => `${fixed(r.single.ms, 0)} / ${r.single.parses} / ${r.single.reads}`),
    rows('Batch change: time (ms) / parsed', r => `${fixed(r.batch.ms, 0)} / ${r.batch.parses} (of ${r.batch.changed + r.batch.added} changed)`),
    rows('Reopen the index: time (ms) / parsed / read', r => `${fixed(r.warm.ms, 0)} / ${r.warm.parses} / ${r.warm.reads}`),
    rows('Query: p50 / p95 / max (ms)', r => `${fixed(r.query.p50, 2)} / ${fixed(r.query.p95, 2)} / ${fixed(r.query.max, 1)}`),
    rows('Absent name: p50 / p95 (ms)', r => `${fixed(r.absentQuery.p50, 1)} / ${fixed(r.absentQuery.p95, 1)}`),
    rows('Exact name: recall@1', r => rate(r.retrieval.exact, 'top1')),
    rows('Name as words: recall@10', r => rate(r.retrieval.words, 'top10')),
    rows('Other naming style: recall@10', r => rate(r.retrieval['other style'], 'top10')),
    rows('Absent names that returned a result', r => fixed(r.negativeFalsePositives * 100) + '%'),
    rows('Who imports a file: precision / recall', r => `${fixed(r.importers.precision * 100)}% / ${fixed(r.importers.recall * 100)}%`),
    rows('Relative imports resolved', r => fixed(r.importsResolved * 100) + '%'),
    '',
    'Counts (files parsed and read) are gated; times are reported for comparison and never fail a run.',
  ].join('\n');
}
