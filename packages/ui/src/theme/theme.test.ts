import { describe, it, expect } from 'vitest';
import { contrastRatio, isHexColor, parseHex, readableOn } from './color.js';
import { BUILT_IN_SEEDS, THEME_PRESETS, deriveThemeVariables, seedForPreference, DEFAULT_CUSTOM_THEME } from './themes.js';
import { sanitizeStoredTheme, DEFAULT_STORED_THEME } from './themeStorage.js';

describe('color helpers', () => {
  it('validates and parses hex', () => {
    expect(isHexColor('#fff')).toBe(true);
    expect(isHexColor('12345g')).toBe(false);
    expect(parseHex('#0a0a0c')).toEqual({ r: 10, g: 10, b: 12 });
    expect(parseHex('nope', { r: 1, g: 2, b: 3 })).toEqual({ r: 1, g: 2, b: 3 });
  });
  it('picks readable text for accents', () => {
    expect(readableOn(parseHex('#ffffff'))).toEqual({ r: 0, g: 0, b: 0 });
    expect(readableOn(parseHex('#111111'))).toEqual({ r: 255, g: 255, b: 255 });
  });
});

describe('deriveThemeVariables', () => {
  it('flips foreground/background between built-in modes', () => {
    const dark = deriveThemeVariables(BUILT_IN_SEEDS.dark);
    const light = deriveThemeVariables(BUILT_IN_SEEDS.light);
    expect(dark['--c-fg']).toBe('255 255 255');
    expect(light['--c-fg']).not.toBe(dark['--c-fg']);
    expect(dark['color-scheme']).toBe('dark');
    expect(light['color-scheme']).toBe('light');
  });
  it('keeps primary text readable in every built-in theme and preset', () => {
    for (const seed of [BUILT_IN_SEEDS.dark, BUILT_IN_SEEDS.light, ...THEME_PRESETS]) {
      expect(contrastRatio(parseHex(seed.text), parseHex(seed.background))).toBeGreaterThanOrEqual(7);
    }
  });
  it('survives invalid user colors by falling back', () => {
    const vars = deriveThemeVariables({ ...BUILT_IN_SEEDS.dark, background: 'zzz' });
    expect(vars['--c-canvas']).toBe('10 10 12');
  });
});

describe('theme preference + storage', () => {
  it('resolves system preference from OS appearance', () => {
    expect(seedForPreference('system', DEFAULT_CUSTOM_THEME, false).mode).toBe('light');
    expect(seedForPreference('system', DEFAULT_CUSTOM_THEME, true).mode).toBe('dark');
    expect(seedForPreference('custom', DEFAULT_CUSTOM_THEME, true)).toBe(DEFAULT_CUSTOM_THEME);
  });
  it('sanitizes corrupt persisted data', () => {
    expect(sanitizeStoredTheme(null)).toEqual(DEFAULT_STORED_THEME);
    const t = sanitizeStoredTheme({ preference: 'bogus', custom: { background: 'red', accent: '#abc', mode: 'light' } });
    expect(t.preference).toBe('system');
    expect(t.custom.background).toBe(DEFAULT_CUSTOM_THEME.background);
    expect(t.custom.accent).toBe('#abc');
    expect(t.custom.mode).toBe('light');
  });
});

import { exportTheme, importTheme } from './themeShare.js';

describe('overrides and sharing', () => {
  it('applies valid overrides and ignores invalid ones', () => {
    const base = { ...BUILT_IN_SEEDS.dark };
    const vars = deriveThemeVariables({ ...base, overrides: { sidebar: '#112233', danger: 'nope' } });
    expect(vars['--c-sidebar']).toBe('17 34 51');
    expect(vars['--c-danger']).toBe(deriveThemeVariables(base)['--c-danger']);
  });
  it('round-trips a theme through export/import', () => {
    const theme = { ...DEFAULT_CUSTOM_THEME, name: 'Mine', overrides: { hover: '#334455' } };
    const result = importTheme(exportTheme(theme));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.theme).toEqual(theme);
  });
  it('rejects malformed, foreign and oversized files', () => {
    expect(importTheme('{').ok).toBe(false);
    expect(importTheme('{"format":"other"}').ok).toBe(false);
    expect(importTheme('x'.repeat(30_000)).ok).toBe(false);
    expect(importTheme('{"format":"flexcrew-theme","version":99,"theme":{}}').ok).toBe(false);
  });
  it('sanitizes hostile imported values', () => {
    const r = importTheme('{"format":"flexcrew-theme","version":1,"theme":{"background":"url(x)","overrides":{"danger":"red","evil":"#fff","sidebar":"#abcdef"}}}');
    expect(r.ok && r.theme.background).toBe(DEFAULT_CUSTOM_THEME.background);
    expect(r.ok && r.theme.overrides).toEqual({ sidebar: '#abcdef' });
  });
});
