/**
 * Speaking speed for FlexCrew's voice (Settings → Voice), shared by every speech path so "1.25×"
 * means the same thing for calls, Read aloud and the voice preview.
 *
 * The range stays inside what every engine accepts: OpenAI speech and OpenAI Realtime take up to
 * 1.5×, Kokoro and the system voices go higher. Gemini Live has no speed control.
 */

export const SPEECH_RATE_MIN = 0.75;
export const SPEECH_RATE_MAX = 1.5;
export const SPEECH_RATE_DEFAULT = 1;
export const SPEECH_RATE_STEP = 0.05;

/** Clamp any value to the supported range; non-numbers fall back to normal speed. */
export function clampSpeechRate(rate: unknown): number {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return SPEECH_RATE_DEFAULT;
  const clamped = Math.min(SPEECH_RATE_MAX, Math.max(SPEECH_RATE_MIN, rate));
  // Snap to the slider step so stored values stay tidy (e.g. 1.2500000001 → 1.25).
  return Math.round(clamped / SPEECH_RATE_STEP) * SPEECH_RATE_STEP;
}

/** True when the rate is effectively normal speed (engines can omit the parameter). */
export function isNormalSpeechRate(rate: number): boolean {
  return Math.abs(rate - SPEECH_RATE_DEFAULT) < SPEECH_RATE_STEP / 2;
}

/** macOS `say -r` takes words per minute; ~175 wpm is its normal speed. */
export function macSayWordsPerMinute(rate: number): number {
  return Math.round(175 * clampSpeechRate(rate));
}

/** Plain-language label for the slider: "Normal", "1.25× faster", "0.9× slower". */
export function speechRateLabel(rate: number): string {
  const r = clampSpeechRate(rate);
  if (isNormalSpeechRate(r)) return 'Normal';
  const value = `${Number(r.toFixed(2))}×`;
  return r > SPEECH_RATE_DEFAULT ? `${value} faster` : `${value} slower`;
}
