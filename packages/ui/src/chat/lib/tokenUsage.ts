/** "1.2k in · 340 out": a short label for the tokens a reply used. Null when nothing was reported. */
export function formatTokenUsage(usage?: { input: number; output: number }): string | null {
  if (!usage || (!usage.input && !usage.output)) return null;
  const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));
  return `${short(usage.input)} in · ${short(usage.output)} out`;
}
