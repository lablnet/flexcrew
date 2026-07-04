export interface PaletteItem {
  id: string;
  title: string;
  group: string;
  /** Secondary text, e.g. the shortcut or the mode. */
  hint?: string;
  /** Extra words that should match but aren't displayed. */
  keywords?: string[];
  run: () => void;
}

/**
 * Scores how well `query` matches `item`: title prefix > word prefix > substring > subsequence.
 * Returns -1 for no match so callers can drop the item.
 */
export function scoreItem(item: PaletteItem, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const title = item.title.toLowerCase();
  if (title.startsWith(q)) return 100 - title.length * 0.01;
  if (title.split(/[\s/·-]+/).some(word => word.startsWith(q))) return 80;
  if (title.includes(q)) return 60;
  if ((item.keywords ?? []).some(k => k.toLowerCase().includes(q)) || item.group.toLowerCase().includes(q)) return 40;
  // Subsequence match ("nwch" → "New chat"); too noisy for very short queries.
  if (q.length < 3) return -1;
  let i = 0;
  for (const ch of title) if (ch === q[i]) i++;
  return i === q.length ? 20 : -1;
}

/** Filters and orders items for a query; with an empty query, keeps the given order. */
export function filterPaletteItems(items: PaletteItem[], query: string): PaletteItem[] {
  if (!query.trim()) return items;
  return items
    .map(item => ({ item, score: scoreItem(item, query) }))
    .filter(entry => entry.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item);
}

/** Groups consecutive items by group label, preserving order of first appearance. */
export function groupPaletteItems(items: PaletteItem[]): Array<{ group: string; items: PaletteItem[] }> {
  const groups: Array<{ group: string; items: PaletteItem[] }> = [];
  for (const item of items) {
    const existing = groups.find(g => g.group === item.group);
    if (existing) existing.items.push(item); else groups.push({ group: item.group, items: [item] });
  }
  return groups;
}
