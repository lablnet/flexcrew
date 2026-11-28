/** Latency statistics shared by benchmarks and runtime timing. Pure. */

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
