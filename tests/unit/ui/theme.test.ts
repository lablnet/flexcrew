import { describe, it, expect } from 'vitest';
import { THEMES, getThemeColors, applyThemeMarkup } from '../../../src/ui/theme.js';

describe('getThemeColors', () => {
  it('returns classic theme by default', () => {
    expect(getThemeColors()).toEqual(THEMES.classic);
  });

  it('resolves named themes case-insensitively', () => {
    expect(getThemeColors('EMERALD').primary).toBe('green');
    expect(getThemeColors('ocean').primary).toBe('blue');
    expect(getThemeColors('Sunset').primary).toBe('magenta');
  });

  it('falls back to classic for unknown themes', () => {
    expect(getThemeColors('neon')).toEqual(THEMES.classic);
  });
});

describe('applyThemeMarkup', () => {
  it('replaces semantic tags with theme colors', () => {
    const result = applyThemeMarkup(
      '[primary]Hello[/primary] [accent]World[/accent]',
      'emerald'
    );
    expect(result).toBe('[green]Hello[/green] [magenta]World[/magenta]');
  });

  it('maps all semantic color tags', () => {
    const input = [
      '[primary]p[/primary]',
      '[secondary]s[/secondary]',
      '[accent]a[/accent]',
      '[warning]w[/warning]',
      '[success]ok[/success]',
      '[error]e[/error]',
    ].join(' ');
    const result = applyThemeMarkup(input, 'ocean');
    expect(result).toContain('[blue]p[/blue]');
    expect(result).toContain('[cyan]s[/cyan]');
    expect(result).toContain('[yellow]a[/yellow]');
    expect(result).toContain('[green]ok[/green]');
    expect(result).toContain('[red]e[/red]');
  });
});