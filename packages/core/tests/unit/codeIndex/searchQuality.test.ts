import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAnnotatedSource } from '../../../src/services/codeIndex/benchmark/accuracy.js';
import { languageForPath } from '../../../src/services/codeIndex/catalog/languages.js';
import { enrichSymbols } from '../../../src/services/codeIndex/indexing/enrichSymbols.js';
import { createSourceParser } from '../../../src/services/codeIndex/parsing/parseWorker.js';
import { CANDIDATE_LIMIT, selectCandidates } from '../../../src/services/codeIndex/search/query.js';
import { rankCandidates } from '../../../src/services/codeIndex/search/ranker.js';
import { queryTerms, squash, subwords } from '../../../src/services/codeIndex/search/terms.js';
import type { CodeSymbol } from '../../../src/services/codeIndex/types.js';
import { CORPUS_DIRECTORY } from './accuracy/measure.js';

/**
 * How well search finds a symbol when it is asked for in the ways people ask. The targets are the
 * declarations marked by hand in the accuracy corpus (real symbols of 18 languages, answers not
 * produced by any parser) whose name is unique there; each is asked for in five ways. A search
 * succeeds at rank k when the target is among its first k results. The previous search (a
 * substring match of whole words, scored by where it hit) is kept here as the baseline to beat.
 */
type Variant = 'exact' | 'lowercase' | 'words' | 'other style' | 'prefix' | 'inside';
interface Target { path: string; name: string }

async function corpusSymbols(): Promise<{ all: CodeSymbol[]; targets: Target[] }> {
  const parse = createSourceParser();
  const all: CodeSymbol[] = [];
  const marked: Target[] = [];
  for (const file of readdirSync(CORPUS_DIRECTORY).sort()) {
    const language = languageForPath(file)!;
    const annotated = parseAnnotatedSource(readFileSync(join(CORPUS_DIRECTORY, file), 'utf8'));
    const parsed = await parse({ path: file, source: annotated.source, language: language.id, parser: language.parser });
    all.push(...enrichSymbols(file, parsed.symbols));
    for (const expected of annotated.expected) if (!expected.optional) marked.push({ path: file, name: expected.name });
  }
  // A name that several symbols share cannot be asked for by name alone.
  const count = new Map<string, number>();
  for (const symbol of all) count.set(squash(symbol.name), (count.get(squash(symbol.name)) ?? 0) + 1);
  const targets = marked.filter(target => count.get(squash(target.name)) === 1 && all.some(symbol => symbol.path === target.path && symbol.name === target.name));
  return { all, targets };
}

function asked(name: string): Record<Variant, string | undefined> {
  const words = subwords(name);
  const hasUpper = /[A-Z]/.test(name);
  return {
    exact: name,
    lowercase: name.toLowerCase(),
    words: words.length > 1 ? words.join(' ') : undefined,
    'other style': hasUpper && words.length > 1 ? words.join('_') : name.includes('_') && words.length > 1 ? words.map((word, i) => (i ? word[0]!.toUpperCase() + word.slice(1) : word)).join('') : undefined,
    prefix: name.length >= 6 ? name.slice(0, Math.ceil(name.length * 0.6)) : undefined,
    inside: name.length >= 8 ? name.slice(Math.floor(name.length / 4), name.length - Math.floor(name.length / 4)) : undefined,
  };
}

function search(all: CodeSymbol[], query: string): CodeSymbol[] {
  const terms = queryTerms(query);
  let candidates = selectCandidates(all, { terms, mode: 'all', limit: CANDIDATE_LIMIT });
  if (!candidates.length && terms.length > 1) candidates = selectCandidates(all, { terms, mode: 'any', limit: CANDIDATE_LIMIT });
  return rankCandidates(candidates, { terms, raw: query }, 10);
}

/** The search this one replaced: whole words, substring hits in the name (10) or the rest (1), exact name 100. */
function previousSearch(all: CodeSymbol[], query: string): CodeSymbol[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return all.map(symbol => {
    const name = symbol.name.toLowerCase();
    const text = `${symbol.qualifiedName} ${symbol.signature} ${symbol.path}`.toLowerCase();
    return { symbol, score: (name === query.toLowerCase() ? 100 : 0) + words.reduce((sum, word) => sum + (name.includes(word) ? 10 : text.includes(word) ? 1 : 0), 0) };
  }).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score || (a.symbol.id < b.symbol.id ? -1 : 1)).slice(0, 10).map(hit => hit.symbol);
}

function measure(all: CodeSymbol[], targets: Target[], find: (all: CodeSymbol[], query: string) => CodeSymbol[]) {
  const sums = new Map<Variant, { asked: number; top1: number; top5: number; reciprocal: number }>();
  for (const target of targets) {
    for (const [variant, query] of Object.entries(asked(target.name)) as Array<[Variant, string | undefined]>) {
      if (!query) continue;
      const entry = sums.get(variant) ?? { asked: 0, top1: 0, top5: 0, reciprocal: 0 };
      const rank = find(all, query).findIndex(symbol => symbol.path === target.path && symbol.name === target.name) + 1;
      entry.asked++;
      if (rank === 1) entry.top1++;
      if (rank >= 1 && rank <= 5) entry.top5++;
      if (rank >= 1) entry.reciprocal += 1 / rank;
      sums.set(variant, entry);
    }
  }
  return sums;
}

describe('search quality on real declarations', () => {
  it('finds a symbol asked for in five ways, far better than the previous search', async () => {
    const { all, targets } = await corpusSymbols();
    expect(targets.length).toBeGreaterThan(50);
    const now = measure(all, targets, search);
    const before = measure(all, targets, previousSearch);
    const mrr = (sums: ReturnType<typeof measure>, variant: Variant) => sums.get(variant)!.reciprocal / sums.get(variant)!.asked;
    const table = [...now.keys()].map(variant => `${variant}: ${now.get(variant)!.asked} asked, MRR ${mrr(now, variant).toFixed(3)} (was ${mrr(before, variant).toFixed(3)}), top 1 ${now.get(variant)!.top1}, top 5 ${now.get(variant)!.top5}`);
    console.log(`\n${table.join('\n')}`);
    // Whole names and the same name in another style or as words must be found at the top.
    for (const variant of ['exact', 'lowercase', 'words', 'other style'] as const) expect(mrr(now, variant), variant).toBeGreaterThanOrEqual(0.95);
    // A piece of a name is found, though other names contain it too: those ties are broken by what
    // a reader wants first (definitions, exported, top-level, source), not by luck, so the score
    // may differ a little from the previous search's, which broke them by id.
    expect(mrr(now, 'prefix')).toBeGreaterThanOrEqual(0.85);
    expect(mrr(now, 'inside')).toBeGreaterThanOrEqual(0.85);
    for (const variant of now.keys()) expect(mrr(now, variant) + 0.05, variant).toBeGreaterThanOrEqual(mrr(before, variant));
    // Asking in another naming style is the case the previous search could not do at all.
    expect(mrr(now, 'other style') - mrr(before, 'other style')).toBeGreaterThan(0.5);
    expect(mrr(now, 'words')).toBeGreaterThanOrEqual(mrr(before, 'words'));
  }, 120_000);
});
