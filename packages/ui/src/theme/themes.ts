import { channels, hslChannels, isHexColor, mix, parseHex, readableOn, toHex, type Rgb } from './color.js';

export type ThemeMode = 'dark' | 'light';
export type ThemePreference = 'system' | 'dark' | 'light' | 'custom';

/** The handful of colors a user can edit. Everything else is derived from these. */
/** Optional per-token colors that replace the derived value for that token. */
export const OVERRIDE_KEYS = ['sidebar', 'surface', 'input', 'hover', 'subtle', 'success', 'warning', 'danger'] as const;
export type OverrideKey = typeof OVERRIDE_KEYS[number];
export type ThemeOverrides = Partial<Record<OverrideKey, string>>;

/** Human labels for the advanced editor, in display order. */
export const OVERRIDE_LABELS: Record<OverrideKey, { label: string; hint: string }> = {
  sidebar: { label: 'Sidebar', hint: 'Sidebar and window frame' },
  surface: { label: 'Cards & menus', hint: 'Raised panels, popovers, dialogs' },
  input: { label: 'Inputs', hint: 'Text fields and the composer' },
  hover: { label: 'Hover & selected', hint: 'Hovered and selected surfaces' },
  subtle: { label: 'Secondary text', hint: 'Captions and descriptions' },
  success: { label: 'Success', hint: 'Positive status color' },
  warning: { label: 'Warning', hint: 'Caution status color' },
  danger: { label: 'Danger', hint: 'Errors and destructive actions' },
};

export interface ThemeSeed {
  mode: ThemeMode;
  /** Advanced: explicit colors for individual tokens (custom themes only). */
  overrides?: ThemeOverrides;
  /** Main canvas / background. */
  background: string;
  /** Accent used for primary actions and highlights. */
  accent: string;
  /** Primary text color. */
  text: string;
}

export interface CustomThemeSettings extends ThemeSeed {
  name: string;
}

export const BUILT_IN_SEEDS: Record<ThemeMode, ThemeSeed> = {
  dark: { mode: 'dark', background: '#0a0a0c', accent: '#6366f1', text: '#ffffff' },
  light: { mode: 'light', background: '#f6f6f8', accent: '#4f46e5', text: '#16161d' },
};

/** Ready-made starting points for the custom theme builder. */
export const THEME_PRESETS: ReadonlyArray<CustomThemeSettings> = [
  { name: 'Midnight', mode: 'dark', background: '#0a0a0c', accent: '#6366f1', text: '#ffffff' },
  { name: 'Graphite', mode: 'dark', background: '#161618', accent: '#a1a1aa', text: '#f4f4f5' },
  { name: 'Forest', mode: 'dark', background: '#0b1210', accent: '#10b981', text: '#ecfdf5' },
  { name: 'Ember', mode: 'dark', background: '#140e0c', accent: '#f97316', text: '#fff7ed' },
  { name: 'Rose', mode: 'dark', background: '#150c11', accent: '#ec4899', text: '#fdf2f8' },
  { name: 'Paper', mode: 'light', background: '#fbfaf7', accent: '#c2410c', text: '#1c1917' },
  { name: 'Ocean', mode: 'light', background: '#f3f7fb', accent: '#0284c7', text: '#0f172a' },
  { name: 'Mint', mode: 'light', background: '#f4faf6', accent: '#059669', text: '#052e1c' },
];

export const DEFAULT_CUSTOM_THEME: CustomThemeSettings = { ...THEME_PRESETS[0]!, name: 'My theme' };

/** CSS custom properties (name → value) produced for a seed. */
export type ThemeVariables = Record<string, string>;

const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };

/**
 * Expands a small seed into the full token set.
 *
 * Surfaces step away from the background toward the text color so elevation reads
 * correctly in both modes (lighter in dark mode, whiter/darker in light mode).
 * `--c-fg` is also what Tailwind's legacy `white` utilities resolve to, which is
 * how existing `text-white` / `bg-white/[0.04]` classes adapt without edits.
 */
/** Options that change the derived tokens without changing the theme itself. */
export interface ThemeOptions {
  /** Accessibility: secondary text and borders move toward the text colour (see `applyMoreContrast`). */
  moreContrast?: boolean;
}

export function deriveThemeVariables(seed: ThemeSeed, options: ThemeOptions = {}): ThemeVariables {
  const bg = parseHex(seed.background, parseHex(BUILT_IN_SEEDS[seed.mode].background));
  const fg = parseHex(seed.text, parseHex(BUILT_IN_SEEDS[seed.mode].text));
  const accent = parseHex(seed.accent, parseHex(BUILT_IN_SEEDS[seed.mode].accent));
  const dark = seed.mode === 'dark';
  // Surfaces: in light mode elevated panels go toward white; in dark mode toward text.
  const lift = (t: number) => mix(bg, dark ? fg : WHITE, t);
  const sink = (t: number) => mix(bg, dark ? BLACK : fg, t);

  const brandHover = mix(accent, dark ? WHITE : BLACK, 0.12);
  // Text-on-dark accent tints (indigo-300/200 equivalents): lighter in dark, deeper in light.
  const brandLight = mix(accent, dark ? WHITE : BLACK, dark ? 0.25 : 0.2);
  const brandLighter = mix(accent, dark ? WHITE : BLACK, dark ? 0.45 : 0.35);
  const brandLightest = mix(accent, dark ? WHITE : BLACK, dark ? 0.65 : 0.5);

  const card = lift(dark ? 0.06 : 0.9);
  const popover = lift(dark ? 0.08 : 1);
  // Light themes need a darker secondary tone to keep 4.5:1 on tinted canvases and sidebars.
  const mutedText = mix(fg, bg, dark ? 0.42 : 0.28);
  const border = mix(bg, fg, dark ? 0.12 : 0.14);

  const v: ThemeVariables = {
    '--c-fg': channels(fg),
    '--c-inverse': channels(bg),
    '--c-on-brand': channels(readableOn(accent)),
    '--c-canvas': channels(bg),
    '--c-sidebar': channels(dark ? sink(0.35) : mix(bg, fg, 0.03)),
    '--c-card': channels(card),
    '--c-elevated': channels(dark ? lift(0.07) : WHITE),
    '--c-input': channels(dark ? lift(0.09) : WHITE),
    '--c-panel': channels(dark ? lift(0.1) : mix(bg, fg, 0.04)),
    '--c-hover': channels(dark ? lift(0.14) : mix(bg, fg, 0.07)),
    '--c-menu': channels(dark ? lift(0.15) : WHITE),
    '--c-brand': channels(accent),
    '--c-brand-hover': channels(brandHover),
    '--c-brand-light': channels(brandLight),
    '--c-brand-lighter': channels(brandLighter),
    '--c-brand-lightest': channels(brandLightest),
    '--c-brand-muted': channels(mix(accent, dark ? WHITE : BLACK, 0.2)),
    '--c-subtle': channels(mutedText),
    '--c-subtle-light': channels(mix(fg, bg, dark ? 0.2 : 0.14)),
    '--c-subtle-muted': channels(mix(fg, bg, dark ? 0.38 : 0.3)),
    '--c-subtle-dim': channels(mix(fg, bg, dark ? 0.55 : 0.42)),
    // Status colors keep a hue but shift lightness for contrast on the current mode.
    '--c-success': channels(dark ? { r: 110, g: 231, b: 183 } : { r: 4, g: 120, b: 87 }),
    '--c-warning': channels(dark ? { r: 252, g: 211, b: 77 } : { r: 161, g: 73, b: 8 }),
    '--c-danger': channels(dark ? { r: 252, g: 165, b: 165 } : { r: 185, g: 28, b: 28 }),
    // Categorical hues (file types, tags): lighter in dark mode, deeper in light mode for contrast.
    '--c-blue': channels(dark ? { r: 96, g: 165, b: 250 } : { r: 29, g: 78, b: 216 }),
    '--c-purple': channels(dark ? { r: 192, g: 132, b: 252 } : { r: 126, g: 34, b: 206 }),
    '--c-sky': channels(dark ? { r: 56, g: 189, b: 248 } : { r: 3, g: 105, b: 161 }),
    '--c-pink': channels(dark ? { r: 244, g: 114, b: 182 } : { r: 190, g: 24, b: 93 }),
    // Shared UI library (shadcn-style) HSL tokens.
    '--background': hslChannels(bg),
    '--foreground': hslChannels(fg),
    '--card': hslChannels(card),
    '--card-foreground': hslChannels(fg),
    '--popover': hslChannels(popover),
    '--popover-foreground': hslChannels(fg),
    '--primary': hslChannels(accent),
    '--primary-foreground': hslChannels(readableOn(accent)),
    '--secondary': hslChannels(mix(bg, fg, 0.1)),
    '--secondary-foreground': hslChannels(fg),
    '--muted': hslChannels(mix(bg, fg, dark ? 0.12 : 0.07)),
    '--muted-foreground': hslChannels(mutedText),
    '--accent': hslChannels(mix(bg, fg, dark ? 0.12 : 0.07)),
    '--accent-foreground': hslChannels(fg),
    '--destructive': hslChannels(dark ? { r: 153, g: 27, b: 27 } : { r: 220, g: 38, b: 38 }),
    '--destructive-foreground': hslChannels(WHITE),
    '--border': hslChannels(border),
    '--input': hslChannels(border),
    '--ring': hslChannels(accent),
    // Diff / code surfaces.
    '--c-code': channels(dark ? sink(0.4) : mix(bg, fg, 0.04)),
    '--c-scrim': dark ? '0 0 0' : '15 15 25',
    '--c-scrim-alpha': dark ? '0.7' : '0.4',
    'color-scheme': seed.mode,
  };
  applyOverrides(v, seed.overrides);
  // After the overrides, so a custom secondary colour is made more readable too.
  if (options.moreContrast) applyMoreContrast(v, fg, bg, dark);
  return v;
}

/** Secondary text tokens, from most to least prominent. */
const SECONDARY_TEXT = ['--c-subtle-light', '--c-subtle', '--c-subtle-muted', '--c-subtle-dim'] as const;

/**
 * "Increase contrast": secondary text moves halfway to the text colour, which takes every
 * built-in theme to 7:1 (WCAG AAA), and borders get strong enough to see at 3:1 (WCAG 1.4.11).
 */
function applyMoreContrast(v: ThemeVariables, fg: Rgb, bg: Rgb, dark: boolean): void {
  for (const name of SECONDARY_TEXT) {
    const [r, g, b] = (v[name] ?? '').split(' ').map(Number);
    if ([r, g, b].every(Number.isFinite)) v[name] = channels(mix({ r: r!, g: g!, b: b! }, fg, 0.5));
  }
  const [r, g, b] = v['--c-subtle']!.split(' ').map(Number);
  v['--muted-foreground'] = hslChannels({ r: r!, g: g!, b: b! });
  const border = hslChannels(mix(bg, fg, dark ? 0.42 : 0.5));
  v['--border'] = border;
  v['--input'] = border;
}

/** Applies valid per-token overrides on top of derived values. Invalid hex is ignored. */
function applyOverrides(v: ThemeVariables, overrides: ThemeOverrides | undefined): void {
  if (!overrides) return;
  const rgbOf = (key: OverrideKey): Rgb | null => {
    const hex = overrides[key];
    return hex && isHexColor(hex) ? parseHex(hex) : null;
  };
  const set = (names: string[], rgb: Rgb) => names.forEach(n => { v[n] = channels(rgb); });
  const sidebar = rgbOf('sidebar'); if (sidebar) set(['--c-sidebar'], sidebar);
  const surface = rgbOf('surface');
  if (surface) { set(['--c-card', '--c-elevated', '--c-menu', '--c-panel'], surface); v['--card'] = hslChannels(surface); v['--popover'] = hslChannels(surface); }
  const input = rgbOf('input'); if (input) set(['--c-input'], input);
  const hover = rgbOf('hover'); if (hover) set(['--c-hover'], hover);
  const subtle = rgbOf('subtle'); if (subtle) { set(['--c-subtle'], subtle); v['--muted-foreground'] = hslChannels(subtle); }
  const success = rgbOf('success'); if (success) set(['--c-success'], success);
  const warning = rgbOf('warning'); if (warning) set(['--c-warning'], warning);
  const danger = rgbOf('danger'); if (danger) set(['--c-danger'], danger);
}

/** Hex of the canvas color — used for the native window background to avoid white flashes. */
export function canvasHex(seed: ThemeSeed): string {
  return toHex(parseHex(seed.background, parseHex(BUILT_IN_SEEDS[seed.mode].background)));
}

export function seedForPreference(
  preference: ThemePreference,
  custom: CustomThemeSettings,
  systemPrefersDark: boolean,
): ThemeSeed {
  if (preference === 'custom') return custom;
  if (preference === 'system') return BUILT_IN_SEEDS[systemPrefersDark ? 'dark' : 'light'];
  return BUILT_IN_SEEDS[preference];
}
