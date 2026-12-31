import { QUERY_VARIANTS, type QueryVariant } from './queryVariants.js';
import type { SearcherReport } from './retrievalRun.js';

export interface RetrievalComparison {
  repository: string;
  targets: number;
  baselineTargets: number;
  ambiguousNames: number;
  index: SearcherReport;
  /** Index results for exactly the targets, ambiguous names and absent queries used by the baseline. */
  pairedIndex: SearcherReport;
  baseline: SearcherReport;
}

const mrr = (report: SearcherReport, variant: QueryVariant): number => report.variants[variant]?.stats.mrr ?? 0;
const recallAt = (report: SearcherReport, variant: QueryVariant, key: 'top1' | 'top5' | 'top10'): number => {
  const stats = report.variants[variant]?.stats;
  return stats?.asked ? stats[key] / stats.asked : 0;
};

/**
 * What the index must achieve against ground truth, and against the search it replaces. Thresholds
 * leave margin below what was measured, so they catch a real loss and not noise. No time is gated.
 */
export function retrievalFailures(comparison: RetrievalComparison): string[] {
  const { index, pairedIndex, baseline } = comparison;
  const failures: string[] = [];
  const need = (ok: boolean, message: string) => { if (!ok) failures.push(message); };
  need(recallAt(index, 'exact', 'top1') >= 0.99, `exact name recall@1 is ${recallAt(index, 'exact', 'top1').toFixed(3)}`);
  need(recallAt(index, 'lowercase', 'top1') >= 0.95, `lowercase recall@1 is ${recallAt(index, 'lowercase', 'top1').toFixed(3)}`);
  for (const variant of ['words', 'other style'] as const) need(recallAt(index, variant, 'top10') >= 0.95, `${variant} recall@10 is ${recallAt(index, variant, 'top10').toFixed(3)}`);
  for (const variant of ['prefix', 'inside'] as const) need(recallAt(index, variant, 'top10') >= 0.9, `${variant} recall@10 is ${recallAt(index, variant, 'top10').toFixed(3)}`);
  need(index.falsePositives <= 0.02, `${(index.falsePositives * 100).toFixed(1)}% of absent names returned a result`);
  need(index.ambiguousRecall >= 0.8, `an ambiguous name finds ${(index.ambiguousRecall * 100).toFixed(0)}% of its declarations in the first ten results`);
  for (const variant of QUERY_VARIANTS) {
    if (variant === 'typo' || !pairedIndex.variants[variant] || !baseline.variants[variant]) continue;
    // Partial names can legitimately match several declarations. With only 20 paired queries,
    // one query can move MRR by 0.05. Allow that resolution (capped at 0.05 for smaller samples),
    // while retaining the existing 0.02 margin for whole names and larger paired samples.
    const tolerance = variant === 'prefix' || variant === 'inside'
      ? Math.max(0.02, Math.min(0.05, 1 / pairedIndex.variants[variant].stats.asked))
      : 0.02;
    need(mrr(pairedIndex, variant) >= mrr(baseline, variant) - tolerance, `${variant}: the index (MRR ${mrr(pairedIndex, variant).toFixed(2)}) is worse than the regex search (${mrr(baseline, variant).toFixed(2)}), beyond the ${tolerance.toFixed(3)} margin`);
  }
  need(mrr(pairedIndex, 'other style') - mrr(baseline, 'other style') >= 0.2, 'another naming style is not clearly better than the regex search');
  return failures;
}

const pct = (value: number) => (value * 100).toFixed(0) + '%';

export function retrievalMarkdown(comparison: RetrievalComparison): string {
  const row = (variant: QueryVariant) => {
    const a = comparison.index.variants[variant];
    const paired = comparison.pairedIndex.variants[variant];
    const b = comparison.baseline.variants[variant];
    if (!a) return undefined;
    const cell = (r: typeof a | undefined) => (r ? `${pct(r.stats.top1 / r.stats.asked)} / ${pct(r.stats.top10 / r.stats.asked)} / ${r.stats.mrr.toFixed(2)} / ${r.latency.p50.toFixed(1)}` : '–');
    return `| ${variant} | ${a.stats.asked} | ${cell(a)} | ${paired?.stats.asked ?? 0} | ${cell(paired)} | ${cell(b)} |`;
  };
  return [
    `## Finding a symbol: index vs regex search (${comparison.repository})`, '',
    `${comparison.targets} declarations asked for in each way with the index, ${comparison.baselineTargets} with the regex search (it reads the whole project on every query). The answer for each is the file it is declared in, taken by parsing the sources directly, not from the index.`, '',
    'Each cell: recall@1 / recall@10 / MRR@10 / median ms per query. Ranking comparisons use the paired index and regex results on the same targets, limited to ten results on both sides; coverage gates use the full index sample. The paired MRR margin is 0.02, or up to 0.05 for partial names on small samples.', '',
    '| Way of asking | Asked (index) | Index | Asked (paired) | Index (paired) | Regex search (paired) |', '|---|---:|---|---:|---|---|',
    ...QUERY_VARIANTS.map(row).filter((line): line is string => !!line), '',
    `Names that exist nowhere returned a result: index ${pct(comparison.index.falsePositives)}, paired index ${pct(comparison.pairedIndex.falsePositives)}, paired regex search ${pct(comparison.baseline.falsePositives)}.`,
    `Names declared in several files (${comparison.ambiguousNames} in the full sample, up to 6 in the paired sample): share of their files in the first ten results: index ${pct(comparison.index.ambiguousRecall)}, paired index ${pct(comparison.pairedIndex.ambiguousRecall)}, paired regex search ${pct(comparison.baseline.ambiguousRecall)}.`,
    '', 'A typo is reported and not gated: the index does not correct spelling.',
  ].join('\n');
}
