import { DEFAULT_CUSTOM_THEME, OVERRIDE_KEYS, type CustomThemeSettings, type ThemeOverrides, type ThemePreference } from './themes.js';
import { isHexColor } from './color.js';

const KEY = 'flexcrew.theme.v1';

export interface StoredTheme {
  preference: ThemePreference;
  custom: CustomThemeSettings;
}

export const DEFAULT_STORED_THEME: StoredTheme = { preference: 'system', custom: DEFAULT_CUSTOM_THEME };

function isPreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'dark' || v === 'light' || v === 'custom';
}

const normalizeHex = (v: unknown): string | null => (typeof v === 'string' && isHexColor(v) ? (v.startsWith('#') ? v : `#${v}`) : null);

/** Keeps only known override keys with valid hex values. */
export function sanitizeOverrides(raw: unknown): ThemeOverrides {
  const out: ThemeOverrides = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of OVERRIDE_KEYS) {
    const hex = normalizeHex((raw as Record<string, unknown>)[key]);
    if (hex) out[key] = hex;
  }
  return out;
}

/** Validates a custom theme from any untrusted source (storage, imported file). */
export function sanitizeCustomTheme(raw: unknown): CustomThemeSettings {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CUSTOM_THEME;
  return {
    name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 40) : d.name,
    mode: c.mode === 'light' ? 'light' : 'dark',
    background: normalizeHex(c.background) ?? d.background,
    accent: normalizeHex(c.accent) ?? d.accent,
    text: normalizeHex(c.text) ?? d.text,
    overrides: sanitizeOverrides(c.overrides),
  };
}

/** Validates untrusted persisted data; anything malformed falls back to defaults. */
export function sanitizeStoredTheme(raw: unknown): StoredTheme {
  if (!raw || typeof raw !== 'object') return DEFAULT_STORED_THEME;
  const r = raw as Record<string, unknown>;
  return { preference: isPreference(r.preference) ? r.preference : 'system', custom: sanitizeCustomTheme(r.custom) };
}

export function loadStoredTheme(): StoredTheme {
  try {
    const text = window.localStorage.getItem(KEY);
    return text ? sanitizeStoredTheme(JSON.parse(text)) : DEFAULT_STORED_THEME;
  } catch {
    return DEFAULT_STORED_THEME;
  }
}

export function saveStoredTheme(theme: StoredTheme): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(theme)); } catch { /* storage unavailable: theme still applies for this session */ }
}
