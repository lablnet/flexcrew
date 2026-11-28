/** Rank-based retrieval and latency statistics. Pure, so the benchmark scripts and tests share them. */

export { percentile, summarizeLatency, type LatencySummary } from '../../../utils/stats/latency.js';

/** How retrieval did over a set of queries. Ranks are 1-based; 0 means the target was not returned. */
export interface RankStats { asked: number; top1: number; top5: number; top10: number; mrr: number }

export function rankStats(ranks: readonly number[]): RankStats {
  const found = (limit: number) => ranks.filter(rank => rank >= 1 && rank <= limit).length;
  const reciprocal = ranks.reduce((sum, rank) => sum + (rank >= 1 ? 1 / rank : 0), 0);
  return { asked: ranks.length, top1: found(1), top5: found(5), top10: found(10), mrr: ranks.length ? reciprocal / ranks.length : 0 };
}

/** The 1-based position of the first result that is the target, or 0. */
export function rankOf<T>(results: readonly T[], isTarget: (result: T) => boolean): number {
  return results.findIndex(isTarget) + 1;
}

/** Precision and recall of a set of answers against the true set. */
export function setScore(found: Iterable<string>, truth: Iterable<string>): { precision: number; recall: number; correct: number } {
  const wanted = new Set(truth);
  const answered = new Set(found);
  let correct = 0;
  for (const item of answered) if (wanted.has(item)) correct++;
  return { precision: answered.size ? correct / answered.size : 1, recall: wanted.size ? correct / wanted.size : 1, correct };
}
