import { describe, expect, it } from 'vitest';
import { withBrowserEngine } from './browserEngine.js';

describe('withBrowserEngine', () => {
  it('names the browser that ran the command', () => {
    expect(withBrowserEngine({ title: 'Example Domain' }, 'chrome')).toEqual({
      title: 'Example Domain',
      browser: "the user's own Chrome (a tab in the FlexCrew tab group)",
    });
    expect((withBrowserEngine({ kind: 'screenshot' }, 'built-in') as { browser: string }).browser).toBe("FlexCrew's built-in browser");
  });

  it('leaves results that are not plain objects alone', () => {
    expect(withBrowserEngine(undefined, 'chrome')).toBeUndefined();
    expect(withBrowserEngine('done', 'chrome')).toBe('done');
    expect(withBrowserEngine([1, 2], 'built-in')).toEqual([1, 2]);
  });
});
