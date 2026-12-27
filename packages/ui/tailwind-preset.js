/** @type {import('tailwindcss').Config} */
const v = name => `rgb(var(--${name}) / <alpha-value>)`;
// Categorical hue: text/border/tint shades follow the theme variable; 600+ stay fixed for solid fills.
const hue = (name, solid) => ({ 200: v(name), 300: v(name), 400: v(name), 500: v(name), 600: solid, 700: solid });
const legacyNeutral = () => ({
  200: v('c-subtle-light'), 300: v('c-subtle-light'), 400: v('c-subtle'), 500: v('c-subtle-dim'),
  600: v('c-subtle-dim'), 700: v('c-hover'), 800: v('c-hover'), 900: v('c-panel'),
});

/**
 * FlexCrew design tokens as a Tailwind preset. Colors resolve to CSS variables set by the theme
 * controller (`theme/themes.ts`), so every utility follows the active theme in desktop and web alike.
 * Apps add their own `content` globs and must include this package's `src`.
 */
export default {
  darkMode: ['class'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      fontSize: {
        '2xs': ['10px', { lineHeight: '14px' }],
        '3xs': ['9px', { lineHeight: '12px' }],
        // Named like the sizes around it: `cn` (tailwind-merge) takes an unknown name such as `text-micro` for a
        // colour and drops it beside a real one, which left the text at 16px.
        '1xs': ['11px', { lineHeight: '15px' }],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        // Theme-driven tokens. Values are "r g b" channels set by lib/theme (see themes.ts),
        // so every utility below (including opacity modifiers) follows the active theme.
        surface: {
          canvas: v('c-canvas'),
          sidebar: v('c-sidebar'),
          card: v('c-card'),
          elevated: v('c-elevated'),
          input: v('c-input'),
          panel: v('c-panel'),
          hover: v('c-hover'),
          menu: v('c-menu'),
          code: v('c-code'),
        },
        brand: {
          DEFAULT: v('c-brand'),
          hover: v('c-brand-hover'),
          light: v('c-brand-light'),
          lighter: v('c-brand-lighter'),
          lightest: v('c-brand-lightest'),
          muted: v('c-brand-muted'),
          on: v('c-on-brand'),
        },
        subtle: {
          DEFAULT: v('c-subtle'),
          light: v('c-subtle-light'),
          muted: v('c-subtle-muted'),
          dim: v('c-subtle-dim'),
        },
        // Legacy palette names used throughout the renderer. Remapping them keeps
        // existing class names working while letting light/custom themes recolor them.
        white: v('c-fg'),
        // Modal backdrop; alpha is theme-specific so light themes aren't smothered.
        scrim: 'rgb(var(--c-scrim) / var(--c-scrim-alpha))',
        indigo: { 200: v('c-brand-lightest'), 300: v('c-brand-lighter'), 400: v('c-brand-light'), 500: v('c-brand'), 600: v('c-brand-hover') },
        violet: { 300: v('c-brand-lighter'), 400: v('c-brand-muted'), 500: v('c-brand'), 600: v('c-brand-hover') },
        zinc: legacyNeutral(),
        slate: legacyNeutral(),
        gray: legacyNeutral(),
        emerald: { 300: v('c-success'), 400: v('c-success'), 500: v('c-success') },
        amber: { 300: v('c-warning'), 400: v('c-warning'), 500: v('c-warning') },
        red: { 300: v('c-danger'), 400: v('c-danger'), 500: v('c-danger'), 600: '#dc2626', 700: '#b91c1c' },
        // Always-white text for solid red buttons regardless of theme.
        solid: '#ffffff',
        blue: hue('c-blue', '#2563eb'),
        purple: hue('c-purple', '#9333ea'),
        sky: hue('c-sky', '#0284c7'),
        pink: hue('c-pink', '#db2777'),
        rose: { 300: v('c-danger'), 400: v('c-danger') },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
};