import type { CodeSymbol, IndexedFile } from '../types.js';

const MAX_RESULTS = 100;

/**
 * Order indexed symbols for a query. An exact name match ranks first, then symbols whose name
 * contains a query word, then those that only mention it in their qualified name, signature or path.
 * Pure: the same snapshot and query always give the same order (ties break on the symbol id).
 */
export function rankSymbols(files: readonly IndexedFile[], query: string, limit: number): CodeSymbol[] {
  const exact = query.toLowerCase();
  const terms = exact.split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return files.flatMap(file => file.symbols).map(symbol => {
    const name = symbol.name.toLowerCase();
    const text = `${symbol.qualifiedName} ${symbol.signature} ${symbol.path}`.toLowerCase();
    const score = (name === exact ? 100 : 0) + terms.reduce((sum, term) => sum + (name.includes(term) ? 10 : text.includes(term) ? 1 : 0), 0);
    return { symbol, score };
  }).filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.symbol.id.localeCompare(b.symbol.id))
    .slice(0, Math.max(1, Math.min(MAX_RESULTS, limit)))
    .map(hit => hit.symbol);
}
