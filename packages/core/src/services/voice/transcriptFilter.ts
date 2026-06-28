/**
 * Clean speech-to-text output before it is used as something the user said.
 *
 * Whisper-family models (offline ONNX Whisper, whisper.cpp, whisper-cli) emit non-speech markers
 * such as `[BLANK_AUDIO]`, `[MUSIC]` or `(keyboard clicking)` for silence and background noise, and
 * sometimes "hallucinate" stock phrases on silent clips. Passing those on makes dictation type them
 * and voice calls send them to the agent as a message. Every STT backend's result goes through
 * `cleanTranscript`; an empty result means "nothing was said".
 */

/** Bracketed tags are never dictated speech in practice: `[BLANK_AUDIO]`, `[ Silence ]`, `[MUSIC PLAYING]`. */
const BRACKET_TAG = /\[[^\]\n]{0,60}\]/g;

/** Parenthesized or starred sound descriptions, only removed when they make up the whole transcript. */
const SOUND_ONLY = /^(?:\s*(?:\([^)\n]{0,60}\)|\*[^*\n]{1,60}\*|♪+[^♪\n]*♪*)\s*)+$/;

/**
 * Stock phrases Whisper produces on silent or near-silent audio. Matched only against the whole
 * cleaned transcript (case- and punctuation-insensitive), never inside real sentences.
 */
const SILENCE_HALLUCINATIONS = new Set([
  'you',
  'thanks for watching',
  'thank you for watching',
  'thanks for watching and see you next time',
  'please subscribe',
  'like and subscribe',
  'subtitles by the amaraorg community',
  'transcribed by otterai',
]);

function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Remove non-speech markers and silence hallucinations from an STT result.
 * Returns `''` when nothing meaningful was said, so callers can ignore the clip.
 */
export function cleanTranscript(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw.replace(BRACKET_TAG, ' ');
  if (SOUND_ONLY.test(text)) return '';
  text = text.replace(/\s+/g, ' ').trim();
  // Nothing left but punctuation or symbols (e.g. "...", "-", "♪").
  if (!/[\p{L}\p{N}]/u.test(text)) return '';
  if (SILENCE_HALLUCINATIONS.has(normalizeForComparison(text))) return '';
  return text;
}
