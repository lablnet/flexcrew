import { describe, expect, it } from 'vitest';
import { matchesFilters, normalizePathPrefix, selectCandidates, symbolKeys } from '../../../src/services/codeIndex/search/query.js';
import { rankCandidates, scoreSymbol } from '../../../src/services/codeIndex/search/ranker.js';
import { queryTerms } from '../../../src/services/codeIndex/search/terms.js';
import { sym } from './builders.js';

const rank = (symbols: ReturnType<typeof sym>[], query: string, limit = 10) => rankCandidates(symbols, { terms: queryTerms(query), raw: query }, limit).map(symbol => symbol.qualifiedName);

describe('ordering results', () => {
  it('puts the whole name first, then names that start with it, then ones that contain it', () => {
    const symbols = [sym('a.ts', 'deepPauseThing'), sym('a.ts', 'pauseQueue'), sym('a.ts', 'pause'), sym('a.ts', 'unpause'), sym('a.ts', 'other', { signature: 'function other(pause: boolean)' })];
    expect(rank(symbols, 'pause')).toEqual(['pause', 'pauseQueue', 'unpause', 'deepPauseThing', 'other']);
  });

  it('prefers the name as typed, among names that are the same without their style', () => {
    expect(rank([sym('a.ts', 'pause_queue'), sym('a.ts', 'pauseQueue')], 'pauseQueue')).toEqual(['pauseQueue', 'pause_queue']);
    expect(rank([sym('a.ts', 'pauseQueue'), sym('a.ts', 'pause_queue')], 'pause_queue')).toEqual(['pause_queue', 'pauseQueue']);
  });

  it('prefers a word of the name to a piece inside a word', () => {
    expect(rank([sym('a.ts', 'compaction'), sym('a.ts', 'packSize')], 'pack size cap')).toEqual(['packSize', 'compaction']);
    expect(rank([sym('a.ts', 'unqueued'), sym('a.ts', 'queueLength')], 'queue')).toEqual(['queueLength', 'unqueued']);
  });

  it('prefers definitions over members and variables, exported over private, top-level over nested', () => {
    const base = { qualifiedName: 'x' };
    expect(rank([sym('a.ts', 'size', { category: 'variable', qualifiedName: 'a.size' }), sym('b.ts', 'size', { category: 'class', qualifiedName: 'b.size' })], 'size')).toEqual(['b.size', 'a.size']);
    // Writing the name's case counts for more than what kind of thing it is.
    expect(rank([sym('a.ts', 'size', { category: 'variable' }), sym('a.ts', 'Size', { category: 'class' })], 'size')).toEqual(['size', 'Size']);
    expect(rank([sym('a.ts', 'size', { category: 'variable' }), sym('a.ts', 'Size', { category: 'class' })], 'Size')).toEqual(['Size', 'size']);
    expect(rank([sym('a.ts', 'run', { qualifiedName: 'private.run', exported: false }), sym('b.ts', 'run', { qualifiedName: 'public.run' })], 'run')).toEqual(['public.run', 'private.run']);
    expect(rank([sym('a.ts', 'run', { qualifiedName: 'A.B.run', depth: 2 }), sym('b.ts', 'run', { qualifiedName: 'run' })], 'run')).toEqual(['run', 'A.B.run']);
    expect(base.qualifiedName).toBe('x');
  });

  it('puts source ahead of tests', () => {
    expect(rank([sym('tests/unit/queue.test.ts', 'queue', { qualifiedName: 'queue(test)' }), sym('src/queue.ts', 'queue')], 'queue')).toEqual(['queue', 'queue(test)']);
    for (const path of ['src/__tests__/a.ts', 'src/a.spec.ts', 'pkg/a_test.go', 'src/ATest.java', 'e2e/a.ts', 'spec/a.rb']) {
      expect(scoreSymbol(sym(path, 'thing'), { terms: ['thing'], raw: 'thing' })).toBeLessThan(scoreSymbol(sym('src/a.ts', 'thing'), { terms: ['thing'], raw: 'thing' }));
    }
    expect(scoreSymbol(sym('src/latest.ts', 'thing'), { terms: ['thing'], raw: 'thing' })).toBe(scoreSymbol(sym('src/a.ts', 'thing'), { terms: ['thing'], raw: 'thing' }));
  });

  it('counts the container, the path and the signature when the name does not hold the term', () => {
    const terms = { terms: ['billing'], raw: 'billing' };
    const inName = scoreSymbol(sym('a.ts', 'billingRun'), terms);
    const inContainer = scoreSymbol(sym('a.ts', 'run', { qualifiedName: 'Billing.run' }), terms);
    const inPath = scoreSymbol(sym('src/billing/a.ts', 'run'), terms);
    const inSignature = scoreSymbol(sym('a.ts', 'run', { signature: 'function run(billing: Billing)' }), terms);
    expect(inName).toBeGreaterThan(inContainer);
    expect(inContainer).toBeGreaterThan(inPath);
    expect(inPath).toBeGreaterThan(inSignature);
  });

  it('is deterministic, limits to between 1 and 100, and returns nothing without terms', () => {
    const symbols = Array.from({ length: 150 }, (_, i) => sym(`f${i}.ts`, `thing${i}`));
    expect(rank(symbols, 'thing', 500)).toHaveLength(100);
    expect(rank(symbols, 'thing', 0)).toHaveLength(1);
    expect(rank([...symbols].reverse(), 'thing', 20)).toEqual(rank(symbols, 'thing', 20));
    expect(rank(symbols, '   ')).toEqual([]);
  });
});

describe('which symbols a query fetches', () => {
  const all = [sym('src/a/queue.ts', 'pauseQueue'), sym('src/a/queue.ts', 'resume', { qualifiedName: 'Queue.resume', depth: 1 }), sym('lib/b.py', 'pause_queue', { language: 'python' })];

  it('builds the keys a symbol is searched by', () => {
    expect(symbolKeys(all[1]!)).toEqual({ nameKey: 'resume', keys: 'resume queueresume src a queue ts' });
  });

  it('matches terms in the name, the qualified name or the path', () => {
    const names = (terms: string[], mode: 'all' | 'any' = 'all') => selectCandidates(all, { terms, mode, limit: 10 }).map(symbol => symbol.qualifiedName);
    expect(names(['pausequeue'])).toEqual(['pause_queue', 'pauseQueue']);
    expect(names(['queue', 'resume'])).toEqual(['Queue.resume']);
    expect(names(['resume', 'lib'], 'any').sort()).toEqual(['Queue.resume', 'pause_queue']);
    expect(names([])).toEqual([]);
  });

  it('normalizes a folder prefix and applies every filter given', () => {
    expect(['./src/', 'src\\', 'src//'].map(normalizePathPrefix)).toEqual(['src', 'src', 'src']);
    expect(matchesFilters(all[0]!, { pathPrefix: 'src/a' })).toBe(true);
    expect(matchesFilters(all[0]!, { pathPrefix: 'src/ab' })).toBe(false);
    expect(matchesFilters(all[2]!, { languages: ['python'], categories: ['function'], exportedOnly: true })).toBe(true);
    expect(matchesFilters(all[2]!, { languages: ['python'], categories: ['class'] })).toBe(false);
  });
});
