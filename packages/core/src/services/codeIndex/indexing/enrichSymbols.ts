import { createHash } from 'node:crypto';
import { symbolCategory } from '../catalog/symbolKinds.js';
import type { CodeSymbol, RawSymbol } from '../types.js';
import { languageForPath } from '../catalog/languages.js';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 24);

/** How many declarations contain a symbol: the part of its qualified name before its own name. */
export function symbolDepth(symbol: Pick<RawSymbol, 'name' | 'qualifiedName'>): number {
  const container = symbol.qualifiedName.endsWith(symbol.name) ? symbol.qualifiedName.slice(0, symbol.qualifiedName.length - symbol.name.length) : '';
  return container ? container.split('.').filter(Boolean).length : 0;
}

/**
 * Whether a symbol is likely part of its file's public surface. There is no single rule: each
 * language says it in its own way (a keyword, a leading underscore, a capital letter), and a
 * parser that only reads declarations cannot see re-exports or build settings. So this is a
 * heuristic for ranking and filtering, never a statement about what other code can reach.
 */
export function isExported(language: string, symbol: Pick<RawSymbol, 'name' | 'signature'> & { depth: number }): boolean {
  const { name, signature, depth } = symbol;
  const hidden = /\b(private|protected|internal|fileprivate)\b/.test(signature);
  switch (language) {
    case 'typescript': case 'javascript':
      // A member follows its modifiers; a top-level declaration must be exported to count.
      return depth > 0 ? !hidden && !name.startsWith('#') : /^export\b/.test(signature);
    case 'python': return !name.startsWith('_') || /^__\w+__$/.test(name);
    case 'go': return /^\p{Lu}/u.test(name);
    case 'rust': return /^pub\b/.test(signature);
    case 'dart': return !name.startsWith('_');
    case 'c': case 'cpp': return !/\bstatic\b/.test(signature);
    case 'lua': return !/^local\b/.test(signature);
    case 'java': case 'csharp': case 'kotlin': case 'scala': case 'swift': case 'php': return !hidden;
    default: return true;
  }
}

/**
 * Give each declaration a stable id: a hash of its file, kind and qualified name. Nothing about
 * its position or content goes in, so editing a body keeps the id (a search result stays usable
 * across the agent's own edits) and renaming or moving it ends the id (a stale one fails loudly
 * instead of reaching another function).
 *
 * Several declarations of one kind and name in a file (overloads, a Python property and its
 * setter) cannot share an id, and their order is not stable, so each also contributes its own
 * signature; two with the same signature are numbered. Adding the second overload therefore
 * changes the first one's id, which is safe: the old id is simply gone.
 */
export function stableIds(path: string, symbols: readonly RawSymbol[]): string[] {
  const keyOf = (symbol: RawSymbol) => `${path}\0${symbol.kind}\0${symbol.qualifiedName}`;
  const groupSize = new Map<string, number>();
  for (const symbol of symbols) groupSize.set(keyOf(symbol), (groupSize.get(keyOf(symbol)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return symbols.map(symbol => {
    const key = groupSize.get(keyOf(symbol))! > 1 ? `${keyOf(symbol)}\0${symbol.signature}` : keyOf(symbol);
    const ordinal = seen.get(key) ?? 0;
    seen.set(key, ordinal + 1);
    return sha(`${key}\0${ordinal}`);
  });
}

/** The symbols a parser found in a file, ready to store: stable ids, category, visibility, depth. */
export function enrichSymbols(path: string, symbols: readonly RawSymbol[]): CodeSymbol[] {
  const language = languageForPath(path);
  const ids = stableIds(path, symbols);
  return symbols.map((symbol, index) => {
    const languageId = symbol.language ?? language?.id ?? '';
    const depth = symbolDepth(symbol);
    return {
      ...symbol,
      id: ids[index]!,
      language: languageId,
      parser: symbol.parser ?? (language?.parser === 'tree-sitter' ? 'tree-sitter' : language?.parser === 'typescript' ? 'typescript' : 'structural'),
      category: symbolCategory(symbol.kind),
      exported: isExported(languageId, { name: symbol.name, signature: symbol.signature, depth }),
      depth,
    };
  });
}
