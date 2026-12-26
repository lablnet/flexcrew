import { describe, it, expect } from 'vitest';
import { contrastRatio, type Rgb } from './color.js';
import { BUILT_IN_SEEDS, THEME_PRESETS, deriveThemeVariables } from './themes.js';

const rgb = (channels: string): Rgb => { const [r, g, b] = channels.split(' ').map(Number); return { r: r!, g: g!, b: b! }; };

const themes = [
  { name: 'built-in dark', seed: BUILT_IN_SEEDS.dark },
  { name: 'built-in light', seed: BUILT_IN_SEEDS.light },
  ...THEME_PRESETS.map(p => ({ name: `preset ${p.name}`, seed: p })),
];

/** Text-bearing tokens must stay readable on every surface they appear on. */
const TEXT_TOKENS: Array<[string, number]> = [
  ['--c-fg', 7], ['--c-subtle', 4.5], ['--c-success', 4.5], ['--c-warning', 4.5], ['--c-danger', 4.5], ['--c-brand-lighter', 4.5],
];

describe('theme contrast (WCAG AA for text)', () => {
  for (const { name, seed } of themes) {
    for (const surface of ['--c-canvas', '--c-sidebar', '--c-card'] as const) {
      it(`${name}: text tokens on ${surface}`, () => {
        const vars = deriveThemeVariables(seed);
        for (const [token, min] of TEXT_TOKENS) {
          const ratio = contrastRatio(rgb(vars[token]!), rgb(vars[surface]!));
          expect(ratio, `${token} on ${surface} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
        }
      });
    }
    it(`${name}: button text on accent`, () => {
      const vars = deriveThemeVariables(seed);
      expect(contrastRatio(rgb(vars['--c-on-brand']!), rgb(vars['--c-brand']!))).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('increase contrast (accessibility setting)', () => {
  const hsl = (value: string): Rgb => {
    const [h, s, l] = value.replace(/%/g, '').split(' ').map(Number) as [number, number, number];
    const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
    const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return { r: f(0), g: f(8), b: f(4) };
  };
  for (const { name, seed } of themes) {
    it(`${name}: secondary text reaches 7:1 and borders 3:1`, () => {
      const vars = deriveThemeVariables(seed, { moreContrast: true });
      for (const surface of ['--c-canvas', '--c-sidebar', '--c-card'] as const) {
        const ratio = contrastRatio(rgb(vars['--c-subtle']!), rgb(vars[surface]!));
        expect(ratio, `--c-subtle on ${surface} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(7);
      }
      expect(contrastRatio(hsl(vars['--border']!), rgb(vars['--c-canvas']!))).toBeGreaterThanOrEqual(3);
    });
    it(`${name}: changes nothing when off`, () => {
      expect(deriveThemeVariables(seed, { moreContrast: false })).toEqual(deriveThemeVariables(seed));
    });
  }

  it('also lifts a custom secondary colour', () => {
    const custom = { ...BUILT_IN_SEEDS.dark, overrides: { subtle: '#555555' } };
    const standard = contrastRatio(rgb(deriveThemeVariables(custom)['--c-subtle']!), rgb(deriveThemeVariables(custom)['--c-canvas']!));
    const more = contrastRatio(rgb(deriveThemeVariables(custom, { moreContrast: true })['--c-subtle']!), rgb(deriveThemeVariables(custom)['--c-canvas']!));
    expect(more).toBeGreaterThan(standard);
  });
});
