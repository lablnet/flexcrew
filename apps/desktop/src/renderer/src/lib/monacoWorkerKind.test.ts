import { describe, expect, it } from 'vitest';
import { workerKindFor } from './monacoWorkerKind.js';

describe('workerKindFor', () => {
  it('routes language labels to their own worker and everything else to the editor worker', () => {
    expect(workerKindFor('json')).toBe('json');
    expect(workerKindFor('scss')).toBe('css');
    expect(workerKindFor('handlebars')).toBe('html');
    expect(workerKindFor('typescript')).toBe('ts');
    expect(workerKindFor('javascript')).toBe('ts');
    expect(workerKindFor('')).toBe('editor');
    expect(workerKindFor('python')).toBe('editor');
  });
});
