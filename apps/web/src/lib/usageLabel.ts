const compact = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));

/** "12k tokens today of 500k" (or without the limit when there is none). */
export function usageLabel(usage: { total: number; limit: number }): string {
  return usage.limit > 0 ? `${compact(usage.total)} tokens today of ${compact(usage.limit)}` : `${compact(usage.total)} tokens today`;
}
