import { describe, it, expect } from 'vitest';
import {
  buildSnippet,
  collectSearchHits,
  collectSearchHitsFromContent,
  hasNonAscii,
  narrowingTerm,
  escapeLike,
  extractMessageText,
  likePatternForJsonContent,
  normalizeSearchQuery,
} from '../../../src/services/session/sessionSearch.js';

describe('sessionSearch helpers', () => {
  it('normalizes queries and rejects too short / too long', () => {
    expect(normalizeSearchQuery('  hello   world ')).toBe('hello world');
    expect(normalizeSearchQuery('a')).toBeNull();
    expect(normalizeSearchQuery('   ')).toBeNull();
    expect(normalizeSearchQuery('x'.repeat(101))).toBeNull();
    expect(normalizeSearchQuery(undefined)).toBeNull();
  });

  it('escapes LIKE wildcards literally', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });

  it('JSON-escapes the query inside the LIKE pattern', () => {
    // content_json stores quotes and newlines escaped, so the pattern must too.
    // JSON turns a quote into \" and LIKE-escaping then doubles that backslash: say \\"hi\\"
    expect(likePatternForJsonContent('say "hi"')).toBe('%say ' + '\\\\' + '"hi' + '\\\\' + '"%');
    expect(likePatternForJsonContent('100%')).toBe('%100\\%%');
  });

  it('extracts text from strings and text-part arrays, ignoring other parts', () => {
    expect(extractMessageText('plain')).toBe('plain');
    expect(extractMessageText([{ type: 'text', text: 'a' }, { type: 'image_url', image_url: 'x' }, 'b'])).toBe('a\nb');
    expect(extractMessageText({ nope: true })).toBe('');
  });

  it('builds a one-line snippet around the first case-insensitive match', () => {
    const text = `${'x '.repeat(60)}Needle in the haystack${' y'.repeat(60)}`;
    const snippet = buildSnippet(text, 'needle')!;
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect(snippet).toContain('Needle in the haystack');
    expect(buildSnippet('nothing here', 'zzz')).toBeNull();
  });

  it('collects one hit per chat, verifies against decoded text, and honours the limit', () => {
    const rows = [
      { name: 'a', content_json: JSON.stringify('first apple pie') },
      { name: 'a', content_json: JSON.stringify('second apple') },
      // Matches LIKE (the word "apple" appears inside JSON syntax) but not the text itself.
      { name: 'b', content_json: JSON.stringify([{ type: 'apple-block', text: 'unrelated' }]) },
      { name: 'c', content_json: 'not json' },
      { name: 'd', content_json: JSON.stringify([{ type: 'text', text: 'Apple tart' }]) },
    ];
    const hits = collectSearchHits(rows, 'apple');
    expect(hits.map(h => h.name)).toEqual(['a', 'd']);
    expect(hits[0]!.snippet).toContain('first apple pie');
    expect(collectSearchHits(rows, 'apple', 1)).toHaveLength(1);
  });

  it('narrows a phrase to its longest word and detects non-ASCII', () => {
    expect(narrowingTerm('launch the checklist')).toBe('checklist');
    expect(narrowingTerm('ab')).toBe('ab');
    expect(hasNonAscii('café')).toBe(true);
    expect(hasNonAscii('cafe')).toBe(false);
  });

  it('matches a phrase across line breaks and repeated spaces', () => {
    const rows = [{ name: 'a', content: 'launch\n  the   checklist today' }, { name: 'b', content: 'checklist then launch' }];
    expect(collectSearchHitsFromContent(rows, 'launch the checklist').map(h => h.name)).toEqual(['a']);
  });

  it('matches non-ASCII text case-insensitively', () => {
    const rows = [{ name: 'a', content: 'Visite de l’ÉCOLE demain' }];
    expect(collectSearchHitsFromContent(rows, 'école').map(h => h.name)).toEqual(['a']);
  });

  it('skips rows that are not valid JSON instead of failing', () => {
    expect(collectSearchHits([{ name: 'x', content_json: '{broken' }, { name: 'y', content_json: JSON.stringify('apple') }], 'apple').map(h => h.name)).toEqual(['y']);
  });
});
