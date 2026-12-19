/**
 * How long a question about a risky action counts down before it ends as a no. Its own file with
 * no imports, because Settings (loaded in the app window too) declares the setting with these bounds.
 */

/** The countdown in seconds: the setting's bounds and default. */
export const CONFIRM_COUNTDOWN_SECONDS = { min: 1, max: 10, default: 5 } as const;

/** A countdown setting as milliseconds, kept inside its bounds; a missing or nonsense value is the default. */
export function countdownMs(seconds: unknown): number {
  const { min, max } = CONFIRM_COUNTDOWN_SECONDS;
  const value = typeof seconds === 'number' && Number.isFinite(seconds) ? Math.round(seconds) : CONFIRM_COUNTDOWN_SECONDS.default;
  return Math.min(max, Math.max(min, value)) * 1000;
}
