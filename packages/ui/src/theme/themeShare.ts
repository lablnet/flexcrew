import { sanitizeCustomTheme } from './themeStorage.js';
import type { CustomThemeSettings } from './themes.js';

const FORMAT = 'flexcrew-theme';
const VERSION = 1;
/** Imported files are user-supplied; refuse anything implausibly large before parsing. */
const MAX_BYTES = 20_000;

export type ImportResult = { ok: true; theme: CustomThemeSettings } | { ok: false; error: string };

/** Serializes a custom theme as a portable, versioned JSON document. */
export function exportTheme(theme: CustomThemeSettings): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, theme }, null, 2);
}

/** Parses and validates a shared theme. Never throws; returns a user-readable error instead. */
export function importTheme(text: string): ImportResult {
  if (text.length > MAX_BYTES) return { ok: false, error: 'That file is too large to be a FlexCrew theme.' };
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'That file is not valid JSON.' }; }
  const doc = data as { format?: unknown; version?: unknown; theme?: unknown } | null;
  if (!doc || doc.format !== FORMAT) return { ok: false, error: 'That file is not a FlexCrew theme.' };
  if (typeof doc.version !== 'number' || doc.version > VERSION) return { ok: false, error: 'This theme was made by a newer version of FlexCrew.' };
  return { ok: true, theme: sanitizeCustomTheme(doc.theme) };
}
