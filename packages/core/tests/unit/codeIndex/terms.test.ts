import { describe, expect, it } from 'vitest';
import { queryTerms, squash, subwords, wordsKey } from '../../../src/services/codeIndex/search/terms.js';

describe('comparing names', () => {
  it('reduces any naming style to the same letters and digits', () => {
    expect(['pauseQueue', 'PauseQueue', 'pause_queue', 'pause-queue', 'PAUSE_QUEUE', 'pause.queue'].map(squash)).toEqual(Array(6).fill('pausequeue'));
    expect(squash('naïve_Ünï')).toBe('naïveünï');
    expect(squash('  _$ ')).toBe('');
  });

  it('keeps path words apart', () => {
    expect(wordsKey('src/Billing_tools/Invoice.test.ts')).toBe('src billing tools invoice test ts');
  });

  it.each([
    ['pauseQueue', ['pause', 'queue']], ['PauseQueue', ['pause', 'queue']], ['pause_queue', ['pause', 'queue']], ['HTTPServer', ['http', 'server']],
    ['parseXMLFile', ['parse', 'xml', 'file']], ['utf8Decode', ['utf8', 'decode']], ['sha256', ['sha256']], ['__init__', ['init']], ['a', ['a']], ['', []],
  ])('splits %s into words', (name, words) => expect(subwords(name)).toEqual(words));

  it('makes one term of a name in any style, and one per space-separated word', () => {
    expect(queryTerms('pauseQueue')).toEqual(['pausequeue']);
    expect(queryTerms('pause_queue')).toEqual(['pausequeue']);
    expect(queryTerms('User.name')).toEqual(['username']);
    expect(queryTerms('  queue   Pause  ')).toEqual(['queue', 'pause']);
    expect(queryTerms('Queue queue QUEUE')).toEqual(['queue']);
    expect(queryTerms('!!! ---')).toEqual([]);
    expect(queryTerms('a b c d e f g h i j')).toHaveLength(8);
  });
});
