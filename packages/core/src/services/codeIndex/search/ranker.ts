import type { CodeSymbol } from '../types.js';
import { squash, subwords, wordsKey } from './terms.js';

const MAX_RESULTS = 100;

/** What a search was for: its terms (see `terms.ts`) and the text as typed. */
export interface RankingQuery {
  terms: readonly string[];
  raw: string;
}

/** Definitions matter more than their members: a search for a name usually wants the thing it names. */
const CATEGORY_BONUS: Record<CodeSymbol['category'], number> = { class: 4, interface: 4, enum: 4, type: 4, function: 3, module: 2, variable: 0 };

const TEST_PATH = /(^|\/)(tests?|__tests__|specs?|e2e)(\/|$)|\.(test|spec)\.[^/]+$|_test\.(go|py|rs)$|Tests?\.(java|cs|kt|swift)$/i;

/**
 * How well a symbol answers a query. The weights are in one place and in order of how clearly
 * the symbol is what was asked for: the whole name, then the start of the name, then a word of
 * the name, then somewhere in the name, then the container it sits in, the path, the signature.
 * Small adjustments then prefer what a reader wants first: exported over private, top-level over
 * nested, definitions over members, source over tests, shorter over longer.
 */
export function scoreSymbol(symbol: CodeSymbol, query: RankingQuery): number {
  const terms = query.terms;
  const phrase = terms.join('');
  const nameKey = squash(symbol.name);
  const qualifiedKey = squash(symbol.qualifiedName);
  const pathKey = wordsKey(symbol.path);
  const words = subwords(symbol.name);
  const signature = symbol.signature.toLowerCase();
  let score = 0;
  if (nameKey === phrase) score += symbol.name === query.raw.trim() ? 110 : 100;
  else if (nameKey.startsWith(phrase)) score += 40;
  else if (nameKey.endsWith(phrase)) score += 25;
  else if (nameKey.includes(phrase)) score += 15;
  for (const term of terms) {
    if (words.includes(term)) score += 12;
    else if (words.some(word => word.startsWith(term))) score += 8;
    else if (nameKey.includes(term)) score += 5;
    else if (qualifiedKey.includes(term)) score += 3;
    else if (pathKey.includes(term)) score += 1;
    else if (signature.includes(term)) score += 0.5;
  }
  if (terms.every(term => nameKey.includes(term))) score += 15;
  score += CATEGORY_BONUS[symbol.category];
  if (symbol.exported) score += 3;
  score -= Math.min(symbol.depth, 3);
  if (TEST_PATH.test(symbol.path)) score -= 4;
  score -= Math.min(10, Math.max(0, nameKey.length - phrase.length) * 0.1);
  return score;
}

/**
 * Order candidates for a query, best first. Pure: the same candidates and query always give the
 * same list (ties break on the qualified name, the path and then the id).
 */
export function rankCandidates(candidates: readonly CodeSymbol[], query: RankingQuery, limit: number): CodeSymbol[] {
  if (!query.terms.length) return [];
  return candidates
    .map(symbol => ({ symbol, score: scoreSymbol(symbol, query) }))
    .sort((a, b) => b.score - a.score
      || a.symbol.qualifiedName.length - b.symbol.qualifiedName.length
      || a.symbol.path.localeCompare(b.symbol.path)
      || (a.symbol.id < b.symbol.id ? -1 : a.symbol.id > b.symbol.id ? 1 : 0))
    .slice(0, Math.max(1, Math.min(MAX_RESULTS, limit)))
    .map(item => item.symbol);
}
