import { DEFAULT_DISPLAY_PREFS, displayStyle, sanitizeDisplayPrefs, type DisplayPrefs } from './displayPrefs.js';

const KEY = 'flexcrew.display.v1';
const listeners = new Set<() => void>();

function load(): DisplayPrefs {
  if (typeof window === 'undefined') return DEFAULT_DISPLAY_PREFS;
  try {
    const text = window.localStorage.getItem(KEY);
    return text ? sanitizeDisplayPrefs(JSON.parse(text)) : DEFAULT_DISPLAY_PREFS;
  } catch {
    return DEFAULT_DISPLAY_PREFS;
  }
}

let prefs = load();

function apply(): void {
  if (typeof document === 'undefined') return;
  for (const [name, value] of Object.entries(displayStyle(prefs))) {
    document.documentElement.style.setProperty(name, value);
  }
}
apply();

/** Single owner of interface size and code font preferences (applied to <html>, persisted locally). */
export const displayController = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  get: () => prefs,
  apply,
  update: (patch: Partial<DisplayPrefs>) => {
    prefs = sanitizeDisplayPrefs({ ...prefs, ...patch });
    try { window.localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* lasts for this session only */ }
    apply();
    listeners.forEach((listener) => listener());
  },
};
