import { describe, expect, it } from 'vitest';
import { rankSymbols } from '../../../src/services/codeIndex/search/ranker.js';
import type { CodeSymbol, IndexedFile } from '../../../src/services/codeIndex/types.js';

function symbol(name: string, path: string, signature = `function ${name}()`): CodeSymbol {
  return { id: `${path}:${name}`, path, name, qualifiedName: name, kind: 'FunctionDeclaration', signature, start: 0, end: 1, line: 1, endLine: 1 };
}
const files: IndexedFile[] = [
  { path: 'queue.ts', hash: 'a', imports: [], symbols: [symbol('pause', 'queue.ts'), symbol('pauseQueue', 'queue.ts'), symbol('resume', 'queue.ts', 'function resume(pause: boolean)')] },
  { path: 'timer.ts', hash: 'b', imports: [], symbols: [symbol('start', 'timer.ts')] },
];

describe('rankSymbols', () => {
  it('puts an exact name first, then names that contain the word, then mentions', () => {
    expect(rankSymbols(files, 'pause', 10).map(hit => hit.name)).toEqual(['pause', 'pauseQueue', 'resume']);
  });

  it('ignores case and matches the path', () => {
    expect(rankSymbols(files, 'PAUSEQUEUE', 10).map(hit => hit.name)).toEqual(['pauseQueue']);
    expect(rankSymbols(files, 'timer', 10).map(hit => hit.name)).toEqual(['start']);
  });

  it('returns nothing for a blank query or no match', () => {
    expect(rankSymbols(files, '   ', 10)).toEqual([]);
    expect(rankSymbols(files, 'missing', 10)).toEqual([]);
  });

  it('keeps the limit between 1 and 100', () => {
    expect(rankSymbols(files, 'pause', 0)).toHaveLength(1);
    expect(rankSymbols(files, 'pause', 2)).toHaveLength(2);
  });
});
