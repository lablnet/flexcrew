import { describe, it, expect } from 'vitest';
import { DEFAULT_DISPLAY_PREFS, displayStyle, sanitizeDisplayPrefs } from './displayPrefs.js';

describe('display prefs', () => {
  it('falls back to defaults for junk', () => {
    expect(sanitizeDisplayPrefs(null)).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(sanitizeDisplayPrefs({ interfaceSize: 'huge', codeFont: 'comic', codeSize: 'x' })).toEqual(DEFAULT_DISPLAY_PREFS);
  });
  it('clamps code size and keeps valid choices', () => {
    expect(sanitizeDisplayPrefs({ codeSize: 99 }).codeSize).toBe(16);
    expect(sanitizeDisplayPrefs({ codeSize: 2 }).codeSize).toBe(11);
    expect(sanitizeDisplayPrefs({ interfaceSize: 'large', codeFont: 'system' })).toMatchObject({ interfaceSize: 'large', codeFont: 'system' });
  });
  it('maps interface size to root font size', () => {
    expect(displayStyle({ ...DEFAULT_DISPLAY_PREFS, interfaceSize: 'compact' })['font-size']).toBe('14px');
    expect(displayStyle(DEFAULT_DISPLAY_PREFS)['--code-font-size']).toBe('12px');
    expect(displayStyle({ ...DEFAULT_DISPLAY_PREFS, interfaceSize: 'larger' })['font-size']).toBe('20px');
  });
  it('lets only the default size follow the room in the window', () => {
    expect(displayStyle(DEFAULT_DISPLAY_PREFS)['font-size']).toMatch(/clamp\(14px, .*100vw.*100vh.*, 16px\)/);
    expect(displayStyle({ ...DEFAULT_DISPLAY_PREFS, interfaceSize: 'large' })['font-size']).toBe('18px');
  });
  it('does not take a name from the object prototype as a size', () => {
    expect(sanitizeDisplayPrefs({ interfaceSize: 'toString' }).interfaceSize).toBe('default');
  });
});
