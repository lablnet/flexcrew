/** Reads a clamped number from localStorage; falls back when missing, corrupt or unavailable. */
export function readStoredNumber(key: string | undefined, fallback: number, min: number, max: number): number {
  if (!key) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
  } catch { return fallback; }
}

export function writeStoredNumber(key: string | undefined, value: number): void {
  if (!key) return;
  try { window.localStorage.setItem(key, String(Math.round(value))); } catch { /* lasts for this session only */ }
}

export function clearStoredNumber(key: string | undefined): void {
  if (!key) return;
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}
