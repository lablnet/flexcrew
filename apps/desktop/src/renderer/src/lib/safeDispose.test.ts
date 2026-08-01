import { describe, expect, it, vi } from 'vitest';
import { guardDispose } from './safeDispose.js';

describe('guardDispose', () => {
  it('lets a normal dispose through', () => {
    const dispose = vi.fn();
    const editor = guardDispose({ dispose });
    editor.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
  it('swallows an error thrown while disposing and reports it', () => {
    const onError = vi.fn();
    const editor = guardDispose({ dispose: () => { throw new Error('InstantiationService has been disposed'); } }, onError);
    expect(() => editor.dispose()).not.toThrow();
    expect(onError).toHaveBeenCalledTimes(1);
  });
  it('returns the same object, so it can wrap an editor inline', () => {
    const editor = { dispose: () => undefined };
    expect(guardDispose(editor)).toBe(editor);
  });
});
