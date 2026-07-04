import { describe, expect, it } from 'vitest';
import { buildFileTree, formatBytes } from './files.js';

const file = (path: string, size = 1) => ({ path, size, modifiedAt: '' });

describe('buildFileTree', () => {
  it('nests paths and sorts folders before files', () => {
    const tree = buildFileTree([file('b.txt'), file('src/z.ts'), file('src/a.ts'), file('a.txt'), file('src/lib/x.ts')]);
    expect(tree.map((n) => n.name)).toEqual(['src', 'a.txt', 'b.txt']);
    expect(tree[0]!.children.map((n) => n.name)).toEqual(['lib', 'a.ts', 'z.ts']);
    expect(tree[0]!.children[0]!.children[0]!.path).toBe('src/lib/x.ts');
  });
  it('formats sizes', () => {
    expect([formatBytes(12), formatBytes(2048), formatBytes(5 * 1024 * 1024)]).toEqual(['12 B', '2.0 KB', '5.0 MB']);
  });
});
