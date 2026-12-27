import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCESSIBILITY_PREFS, applyAccessibility, sanitizeAccessibilityPrefs, systemChoiceStatus } from './accessibilityPrefs.js';

const quietSystem = { reducedMotion: false, moreContrast: false };

describe('sanitizeAccessibilityPrefs', () => {
  it('falls back to defaults for junk, field by field', () => {
    expect(sanitizeAccessibilityPrefs(null)).toEqual(DEFAULT_ACCESSIBILITY_PREFS);
    expect(sanitizeAccessibilityPrefs({ readingFont: 'comic', reduceMotion: 'yes', underlineLinks: 'true', focusAlways: true }))
      .toEqual({ ...DEFAULT_ACCESSIBILITY_PREFS, focusAlways: true });
  });
  it('keeps valid choices', () => {
    const prefs = { ...DEFAULT_ACCESSIBILITY_PREFS, readingFont: 'opendyslexic' as const, moreContrast: 'on' as const, announceReplies: false };
    expect(sanitizeAccessibilityPrefs(prefs)).toEqual(prefs);
  });
});

describe('applyAccessibility', () => {
  it('follows the system while set to "Match system"', () => {
    expect(applyAccessibility(DEFAULT_ACCESSIBILITY_PREFS, quietSystem)).toMatchObject({ reduceMotion: false, moreContrast: false });
    expect(applyAccessibility(DEFAULT_ACCESSIBILITY_PREFS, { reducedMotion: true, moreContrast: true })).toMatchObject({ reduceMotion: true, moreContrast: true });
  });
  it('lets an explicit choice win over the system either way', () => {
    const off = applyAccessibility({ ...DEFAULT_ACCESSIBILITY_PREFS, reduceMotion: 'off' }, { reducedMotion: true, moreContrast: false });
    expect(off.reduceMotion).toBe(false);
    // 'false' (not absent) so the styles' OS media query is overridden too.
    expect(off.attributes['data-reduce-motion']).toBe('false');
    expect(applyAccessibility({ ...DEFAULT_ACCESSIBILITY_PREFS, moreContrast: 'on' }, quietSystem).moreContrast).toBe(true);
  });
  it('sets one attribute per visual choice', () => {
    const { attributes } = applyAccessibility({ ...DEFAULT_ACCESSIBILITY_PREFS, readingFont: 'atkinson', wideTextSpacing: true, underlineLinks: true, focusAlways: true }, quietSystem);
    expect(attributes).toEqual({ 'data-reduce-motion': 'false', 'data-font': 'atkinson', 'data-text-spacing': 'wide', 'data-underline-links': 'true', 'data-focus': 'always' });
  });
});

describe('systemChoiceStatus', () => {
  it('says why a "Match system" choice is on or off', () => {
    expect(systemChoiceStatus('system', true)).toMatch(/because your system asks/);
    expect(systemChoiceStatus('off', false)).toBe('Off.');
  });
});
