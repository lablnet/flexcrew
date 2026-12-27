/**
 * Accessibility preferences: the pure rules. What each choice does to the page lives here, so the
 * settings page only draws the options and `accessibilityController` only applies the result.
 */

export type ReadingFont = 'default' | 'atkinson' | 'opendyslexic';
/** 'system' follows the operating system's own setting. */
export type SystemChoice = 'system' | 'on' | 'off';

export interface AccessibilityPrefs {
  readingFont: ReadingFont;
  /** Reduce motion: animations and smooth scrolling. */
  reduceMotion: SystemChoice;
  /** Increase contrast of secondary text and borders. */
  moreContrast: SystemChoice;
  wideTextSpacing: boolean;
  underlineLinks: boolean;
  /** Show the focus outline after a click too, not only for the keyboard. */
  focusAlways: boolean;
  /** Tell a screen reader when a reply finishes or FlexCrew needs an answer. */
  announceReplies: boolean;
}

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPrefs = {
  readingFont: 'default', reduceMotion: 'system', moreContrast: 'system',
  wideTextSpacing: false, underlineLinks: false, focusAlways: false, announceReplies: true,
};

/** What the operating system asks for, read by the controller from media queries. */
export interface SystemAccessibility {
  reducedMotion: boolean;
  moreContrast: boolean;
}

/** The settings as the page should apply them. */
export interface AppliedAccessibility {
  /** Attributes for <html>; the shared styles and the desktop stylesheet act on them. */
  attributes: Record<string, string>;
  reduceMotion: boolean;
  moreContrast: boolean;
}

const READING_FONTS: readonly ReadingFont[] = ['default', 'atkinson', 'opendyslexic'];
const SYSTEM_CHOICES: readonly SystemChoice[] = ['system', 'on', 'off'];

/** Validates untrusted stored data; anything invalid falls back to the default for that field. */
export function sanitizeAccessibilityPrefs(raw: unknown): AccessibilityPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const d = DEFAULT_ACCESSIBILITY_PREFS;
  return {
    readingFont: pick(r.readingFont, READING_FONTS, d.readingFont),
    reduceMotion: pick(r.reduceMotion, SYSTEM_CHOICES, d.reduceMotion),
    moreContrast: pick(r.moreContrast, SYSTEM_CHOICES, d.moreContrast),
    wideTextSpacing: flag(r.wideTextSpacing, d.wideTextSpacing),
    underlineLinks: flag(r.underlineLinks, d.underlineLinks),
    focusAlways: flag(r.focusAlways, d.focusAlways),
    announceReplies: flag(r.announceReplies, d.announceReplies),
  };
}

const follows = (choice: SystemChoice, system: boolean) => (choice === 'system' ? system : choice === 'on');

/** Turns the preferences and the operating system's settings into what the page applies. */
export function applyAccessibility(prefs: AccessibilityPrefs, system: SystemAccessibility): AppliedAccessibility {
  const reduceMotion = follows(prefs.reduceMotion, system.reducedMotion);
  const moreContrast = follows(prefs.moreContrast, system.moreContrast);
  return {
    reduceMotion,
    moreContrast,
    attributes: {
      // Always 'true' or 'false', so an explicit "off" also overrides the OS media query in the styles.
      'data-reduce-motion': String(reduceMotion),
      'data-font': prefs.readingFont,
      'data-text-spacing': prefs.wideTextSpacing ? 'wide' : 'normal',
      'data-underline-links': String(prefs.underlineLinks),
      'data-focus': prefs.focusAlways ? 'always' : 'keyboard',
    },
  };
}

/** Plain-language copy for the settings page, kept beside the rules it describes. */
export const READING_FONT_OPTIONS: ReadonlyArray<{ id: ReadingFont; label: string; hint: string }> = [
  { id: 'default', label: 'Default', hint: 'Your system’s interface font' },
  { id: 'atkinson', label: 'Atkinson Hyperlegible', hint: 'Letters that are hard to mix up, made for low vision' },
  { id: 'opendyslexic', label: 'OpenDyslexic', hint: 'Heavier letter bottoms that some readers with dyslexia find easier' },
];

export const SYSTEM_CHOICE_OPTIONS: ReadonlyArray<readonly [SystemChoice, string]> = [
  ['system', 'Match system'], ['on', 'On'], ['off', 'Off'],
];

/** One line under a "Match system / On / Off" choice saying what is in effect now and why. */
export function systemChoiceStatus(choice: SystemChoice, active: boolean): string {
  if (choice !== 'system') return active ? 'On.' : 'Off.';
  return active ? 'On now, because your system asks for it.' : 'Off now. It turns on when your system asks for it.';
}
