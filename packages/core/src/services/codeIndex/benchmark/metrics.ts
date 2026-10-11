/** Rank-based retrieval and latency statistics. Pure, so the benchmark scripts and tests share them. */

/** The p-th percentile (0-100) by nearest rank. An empty list has none and gives 0. */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index]!;
}

export interface LatencySummary { count: number; p50: number; p95: number; max: number }

export function summarizeLatency(milliseconds: readonly number[]): LatencySummary {
  return { count: milliseconds.length, p50: percentile(milliseconds, 50), p95: percentile(milliseconds, 95), max: milliseconds.length ? Math.max(...milliseconds) : 0 };
}

/** How retrieval did over a set of queries. Ranks are 1-based; 0 means the target was not returned. */
export interface RankStats { asked: number; top1: number; top5: number; top10: number; mrr: number }

export function rankStats(ranks: readonly number[]): RankStats {
  const found = (limit: number) => ranks.filter(rank => rank >= 1 && rank <= limit).length;
  const reciprocal = ranks.reduce((sum, rank) => sum + (rank >= 1 ? 1 / rank : 0), 0);
  return { asked: ranks.length, top1: found(1), top5: found(5), top10: found(10), mrr: ranks.length ? reciprocal / ranks.length : 0 };
}

/** A fraction of the queries asked, 0 when none were. */
export const recall = (hits: number, asked: number): number => (asked ? hits / asked : 0);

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
