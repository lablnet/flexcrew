import type { CodeSymbol, SymbolFilters, SymbolQuery } from '../types.js';
import { squash, wordsKey } from './terms.js';

/** The most candidates a search fetches before ranking them. */
export const CANDIDATE_LIMIT = 1_000;

/** A folder or file path as the index names it: forward slashes, no leading `./`, no trailing `/`. */
export function normalizePathPrefix(prefix: string): string {
  return prefix.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

/**
 * What a symbol is searched by: its name and qualified name with every separator removed (so
 * naming style does not matter), and its path as separate words (so a term cannot span two
 * folders). The three parts are joined by a space, which no term contains.
 */
export function symbolKeys(symbol: Pick<CodeSymbol, 'name' | 'qualifiedName' | 'path'>): { nameKey: string; keys: string } {
  const nameKey = squash(symbol.name);
  return { nameKey, keys: `${nameKey} ${squash(symbol.qualifiedName)} ${wordsKey(symbol.path)}` };
}

export function matchesFilters(symbol: CodeSymbol, filters: SymbolFilters): boolean {
  if (filters.categories && !filters.categories.includes(symbol.category)) return false;
  if (filters.languages && !filters.languages.includes(symbol.language)) return false;
  if (filters.exportedOnly && !symbol.exported) return false;
  const prefix = filters.pathPrefix === undefined ? '' : normalizePathPrefix(filters.pathPrefix);
  return !prefix || symbol.path === prefix || symbol.path.startsWith(prefix + '/');
}

export function matchesTerms(keys: string, terms: readonly string[], mode: 'all' | 'any'): boolean {
  return mode === 'all' ? terms.every(term => keys.includes(term)) : terms.some(term => keys.includes(term));
}

/**
 * The definition of which symbols a query fetches and in what order, written once. The in-memory
 * store uses it as it is and the SQLite store must give the same answer (the shared store
 * contract tests compare them), so ranking never depends on where the index is kept.
 *
 * Order: an exact name first, then names that begin with the query, then shorter names (counted
 * in characters, as SQLite counts them), then by id so the same query always gives the same list.
 */
export function selectCandidates(symbols: Iterable<CodeSymbol>, query: SymbolQuery): CodeSymbol[] {
  if (!query.terms.length) return [];
  const phrase = query.terms.join('');
  const matched: Array<{ symbol: CodeSymbol; nameKey: string }> = [];
  for (const symbol of symbols) {
    const { nameKey, keys } = symbolKeys(symbol);
    if (matchesTerms(keys, query.terms, query.mode) && matchesFilters(symbol, query)) matched.push({ symbol, nameKey });
  }
  const rank = (nameKey: string) => (nameKey === phrase ? 0 : nameKey.startsWith(phrase) ? 1 : 2);
  return matched
    .sort((a, b) => rank(a.nameKey) - rank(b.nameKey) || [...a.nameKey].length - [...b.nameKey].length || (a.symbol.id < b.symbol.id ? -1 : a.symbol.id > b.symbol.id ? 1 : 0))
    .slice(0, Math.max(1, query.limit))
    .map(item => item.symbol);
}
