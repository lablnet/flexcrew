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
