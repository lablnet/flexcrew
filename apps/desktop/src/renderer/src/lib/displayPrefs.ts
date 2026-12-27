export type InterfaceSize = 'compact' | 'default' | 'large' | 'larger';
export type CodeFont = 'mono' | 'system';

export interface DisplayPrefs {
  interfaceSize: InterfaceSize;
  codeFont: CodeFont;
  /** Code text size in px. */
  codeSize: number;
}

export const DEFAULT_DISPLAY_PREFS: DisplayPrefs = { interfaceSize: 'default', codeFont: 'mono', codeSize: 12 };

/**
 * The default size in a small window. A window can be small, or have few CSS pixels because the page is
 * zoomed in; either way the default gets denser, in proportion to the room that is left, from 16px at the
 * smallest window the app allows (900×600) down to 14px at 720×450. It changes gradually, so zooming in
 * always makes things larger. A size the user picked is never changed. A window that is small by design
 * (a chat in its own window) sets `FIXED_DEFAULT_SIZE` and keeps 16px.
 */
const DEFAULT_SIZE_CSS = 'var(--fixed-default-size, clamp(14px, min(14px + (100vw - 720px) / 90, 14px + (100vh - 450px) / 75), 16px))';
export const FIXED_DEFAULT_SIZE = ['--fixed-default-size', '16px'] as const;

/** Root font size per interface size. All rem-based spacing and text scales with it. */
export const INTERFACE_SIZE_PX: Record<InterfaceSize, number> = { compact: 14, default: 16, large: 18, larger: 20 };

/** The text size choices, shared by Appearance and Accessibility so both show the same steps. */
export const INTERFACE_SIZE_OPTIONS: ReadonlyArray<readonly [InterfaceSize, string]> = [
  ['compact', 'Compact'], ['default', 'Default'], ['large', 'Large'], ['larger', 'Larger'],
];

export const CODE_SIZE_RANGE = { min: 11, max: 16 } as const;

/** Fixed-width stack. A terminal draws a character grid, so it always uses this one, whatever the code font setting says. */
export const MONO_FONT_STACK = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

const FONT_STACKS: Record<CodeFont, string> = {
  mono: MONO_FONT_STACK,
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
};

/** Validates untrusted persisted data; anything invalid falls back to defaults. */
export function sanitizeDisplayPrefs(raw: unknown): DisplayPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const size = Number(r.codeSize);
  return {
    interfaceSize: typeof r.interfaceSize === 'string' && Object.hasOwn(INTERFACE_SIZE_PX, r.interfaceSize) ? r.interfaceSize as InterfaceSize : 'default',
    codeFont: r.codeFont === 'system' ? 'system' : 'mono',
    codeSize: Number.isFinite(size) ? Math.min(CODE_SIZE_RANGE.max, Math.max(CODE_SIZE_RANGE.min, Math.round(size))) : DEFAULT_DISPLAY_PREFS.codeSize,
  };
}

/** CSS variables/properties for the document root. */
export function displayStyle(prefs: DisplayPrefs): Record<string, string> {
  return {
    'font-size': prefs.interfaceSize === 'default' ? DEFAULT_SIZE_CSS : `${INTERFACE_SIZE_PX[prefs.interfaceSize]}px`,
    '--code-font': FONT_STACKS[prefs.codeFont],
    '--code-font-size': `${prefs.codeSize}px`,
  };
}
