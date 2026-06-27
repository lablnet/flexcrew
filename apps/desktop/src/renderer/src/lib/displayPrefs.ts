export type InterfaceSize = 'compact' | 'default' | 'large';
export type CodeFont = 'mono' | 'system';

export interface DisplayPrefs {
  interfaceSize: InterfaceSize;
  codeFont: CodeFont;
  /** Code text size in px. */
  codeSize: number;
}

export const DEFAULT_DISPLAY_PREFS: DisplayPrefs = { interfaceSize: 'default', codeFont: 'mono', codeSize: 12 };

/** Root font size per interface size. All rem-based spacing and text scales with it. */
export const INTERFACE_SIZE_PX: Record<InterfaceSize, number> = { compact: 14, default: 16, large: 18 };

export const CODE_SIZE_RANGE = { min: 11, max: 16 } as const;

const FONT_STACKS: Record<CodeFont, string> = {
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
};

/** Validates untrusted persisted data; anything invalid falls back to defaults. */
export function sanitizeDisplayPrefs(raw: unknown): DisplayPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const size = Number(r.codeSize);
  return {
    interfaceSize: r.interfaceSize === 'compact' || r.interfaceSize === 'large' ? r.interfaceSize : 'default',
    codeFont: r.codeFont === 'system' ? 'system' : 'mono',
    codeSize: Number.isFinite(size) ? Math.min(CODE_SIZE_RANGE.max, Math.max(CODE_SIZE_RANGE.min, Math.round(size))) : DEFAULT_DISPLAY_PREFS.codeSize,
  };
}

/** CSS variables/properties for the document root. */
export function displayStyle(prefs: DisplayPrefs): Record<string, string> {
  return {
    'font-size': `${INTERFACE_SIZE_PX[prefs.interfaceSize]}px`,
    '--code-font': FONT_STACKS[prefs.codeFont],
    '--code-font-size': `${prefs.codeSize}px`,
  };
}
