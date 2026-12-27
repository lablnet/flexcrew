import { canvasHex, deriveThemeVariables, seedForPreference, type ThemeSeed } from './themes.js';
import { loadStoredTheme, saveStoredTheme, type StoredTheme } from './themeStorage.js';

type Listener = () => void;

/**
 * Single owner of the active theme. Applies CSS variables to <html>, persists the
 * choice, follows the OS appearance while the preference is "system", and lets
 * React subscribe through useSyncExternalStore.
 */
class ThemeController {
  private stored: StoredTheme = loadStoredTheme();
  private seed: ThemeSeed;
  private listeners = new Set<Listener>();
  private media: MediaQueryList | null = null;
  private windowBackgroundHandler?: (hex: string) => void | Promise<void>;
  private moreContrast = false;

  setWindowBackgroundHandler(handler: ((hex: string) => void | Promise<void>) | undefined): void {
    this.windowBackgroundHandler = handler;
    if (handler) {
      Promise.resolve(handler(canvasHex(this.seed))).catch(() => { /* cosmetic only */ });
    }
  }

  constructor() {
    this.seed = this.resolve();
    this.apply();
  }

  /** Starts listening for OS appearance changes. Idempotent. */
  watchSystem(): void {
    if (this.media || typeof window === 'undefined') return;
    this.media = window.matchMedia('(prefers-color-scheme: dark)');
    this.media.addEventListener('change', () => {
      if (this.stored.preference !== 'system') return;
      this.refresh();
    });
  }

  getSnapshot = (): StoredTheme => this.stored;
  getSeed = (): ThemeSeed => this.seed;
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Accessibility: raise the contrast of secondary text and borders. The host decides and persists it. */
  setMoreContrast(on: boolean): void {
    if (this.moreContrast === on) return;
    this.moreContrast = on;
    this.refresh();
  }

  update(next: StoredTheme): void {
    this.stored = next;
    this.flashTransition();
    saveStoredTheme(next);
    this.refresh();
  }

  /** Enables a short color transition so mode switches feel smooth, without slowing live slider edits. */
  private flashTransition(): void {
    const root = document.documentElement;
    if (this.stored.preference === 'custom' && root.dataset.theme === 'custom') return;
    root.classList.add('theme-transition');
    window.setTimeout(() => root.classList.remove('theme-transition'), 200);
  }

  private resolve(): ThemeSeed {
    const dark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    return seedForPreference(this.stored.preference, this.stored.custom, dark);
  }

  private refresh(): void {
    this.seed = this.resolve();
    this.apply();
    this.listeners.forEach(l => l());
  }

  private apply(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    for (const [name, value] of Object.entries(deriveThemeVariables(this.seed, { moreContrast: this.moreContrast }))) root.style.setProperty(name, value);
    root.classList.toggle('dark', this.seed.mode === 'dark');
    root.classList.toggle('light', this.seed.mode === 'light');
    root.dataset.theme = this.stored.preference;
    root.dataset.contrast = this.moreContrast ? 'more' : 'standard';
    if (this.windowBackgroundHandler) {
      Promise.resolve(this.windowBackgroundHandler(canvasHex(this.seed))).catch(() => { /* cosmetic only */ });
    }
  }
}

export const themeController = new ThemeController();
