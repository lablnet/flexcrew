/** Kokoro-82M (offline neural voice) voice ids, and how FlexCrew voice presets map onto them. */

/** Valid Kokoro-82M voice IDs bundled in Kokoro v1.0. */
export const KOKORO_VOICE_IDS = new Set([
  'af_heart',
  'af_bella',
  'af_nicole',
  'af_sarah',
  'af_sky',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bf_isabella',
  'bm_george',
  'bm_lewis',
]);

/** Map any FlexCrew voice preset name (OpenAI/Gemini/Kokoro) to a valid Kokoro voice ID. */
export function mapVoicePresetToKokoro(preset?: string): string {
  const clean = (preset ?? '').trim();
  if (KOKORO_VOICE_IDS.has(clean)) return clean;
  switch (clean.toLowerCase()) {
    case 'coral':
    case 'aoede':
    case 'shimmer':
      return 'af_bella';
    case 'sage':
    case 'kore':
      return 'bf_emma';
    case 'ash':
    case 'charon':
    case 'fenrir':
      return 'bm_george';
    case 'verse':
    case 'puck':
    case 'echo':
      return 'am_michael';
    default:
      return 'af_heart';
  }
}
