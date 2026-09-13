import { describe, expect, it } from 'vitest';
import { pruneModels } from './monacoModels.js';

const model = (path: string, log: string[]) => ({ uri: { path }, dispose: () => { log.push(path); } });

describe('pruneModels', () => {
  it('disposes the diff models of files that are no longer shown and nothing else', () => {
    const log: string[] = [];
    const models = ['/changes-before/a.ts', '/changes-after/a.ts', '/changes-before/b.ts', '/changes-after/b.ts', '/file/other.ts'].map(path => model(path, log));
    expect(pruneModels(models, ['changes-before/b.ts', 'changes-after/b.ts'], ['changes-before/', 'changes-after/'])).toBe(2);
    expect(log).toEqual(['/changes-before/a.ts', '/changes-after/a.ts']);
  });
  it('carries on when one model cannot be disposed', () => {
    const log: string[] = [];
    const bad = { uri: { path: '/timeline-before/1/a.ts' }, dispose: () => { throw new Error('busy'); } };
    expect(pruneModels([bad, model('/timeline-after/1/a.ts', log)], [], ['timeline-before/', 'timeline-after/'])).toBe(1);
    expect(log).toEqual(['/timeline-after/1/a.ts']);
  });
});
