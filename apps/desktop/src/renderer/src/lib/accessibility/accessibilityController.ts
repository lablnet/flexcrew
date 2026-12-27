import { themeController } from '@flexcrew/ui';
import {
  DEFAULT_ACCESSIBILITY_PREFS, applyAccessibility, sanitizeAccessibilityPrefs,
  type AccessibilityPrefs, type AppliedAccessibility,
} from './accessibilityPrefs.js';

const KEY = 'flexcrew.accessibility.v1';
const listeners = new Set<() => void>();
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const contrastQuery = window.matchMedia('(prefers-contrast: more)');

function load(): AccessibilityPrefs {
  try { const text = window.localStorage.getItem(KEY); return text ? sanitizeAccessibilityPrefs(JSON.parse(text)) : DEFAULT_ACCESSIBILITY_PREFS; }
  catch { return DEFAULT_ACCESSIBILITY_PREFS; }
}

let prefs = load();
let applied: AppliedAccessibility = apply();

function apply(): AppliedAccessibility {
  const next = applyAccessibility(prefs, { reducedMotion: motionQuery.matches, moreContrast: contrastQuery.matches });
  for (const [name, value] of Object.entries(next.attributes)) document.documentElement.setAttribute(name, value);
  themeController.setMoreContrast(next.moreContrast);
  return next;
}

function refresh(): void {
  applied = apply();
  listeners.forEach(l => l());
}

// "Match system" choices follow the OS while the app runs.
motionQuery.addEventListener('change', refresh);
contrastQuery.addEventListener('change', refresh);

/**
 * Single owner of the accessibility preferences: persisted on this device, applied to <html> as
 * attributes (see `applyAccessibility`) and to the theme's contrast. Imported once in `main.tsx`
 * so the choices apply before the first paint.
 */
export const accessibilityController = {
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  get: () => prefs,
  applied: () => applied,
  update: (patch: Partial<AccessibilityPrefs>) => {
    prefs = sanitizeAccessibilityPrefs({ ...prefs, ...patch });
    try { window.localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* lasts for this session only */ }
    refresh();
  },
};

/** Whether animations and smooth scrolling should be skipped right now (the setting or the OS). */
export function reducedMotionActive(): boolean {
  return applied.reduceMotion;
}

/** The scroll behaviour to pass to `scrollTo` / `scrollIntoView`; CSS cannot override a script's "smooth". */
export function smoothScroll(): ScrollBehavior {
  return applied.reduceMotion ? 'auto' : 'smooth';
}
