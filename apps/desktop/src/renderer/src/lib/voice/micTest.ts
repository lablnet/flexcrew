/**
 * Pure state and plain-language messages for Settings → Voice → "Test microphone".
 * The test records like dictation does and shows what was heard, so people can check the right
 * microphone works (and that FlexCrew understands them) before relying on voice.
 */

export type MicTestPhase = 'idle' | 'listening' | 'transcribing' | 'heard' | 'silent' | 'error';

export interface MicTestState {
  phase: MicTestPhase;
  /** What speech-to-text heard (phase `heard`). */
  heard: string;
  /** Loudest level seen during the test (0..1); tells "too quiet" apart from "nothing at all". */
  peakLevel: number;
  error: string;
}

export const MIC_TEST_IDLE: MicTestState = { phase: 'idle', heard: '', peakLevel: 0, error: '' };

/** The mic is considered to pick up sound at all above this level (same 0..1 meter scale as calls). */
export const MIC_TEST_SOUND_LEVEL = 0.12;

/** How long the test listens before giving up, in ms. */
export const MIC_TEST_MAX_MS = 8_000;

/** Status line shown under the test button. */
export function micTestMessage(state: MicTestState): { text: string; tone: 'info' | 'ok' | 'warn' } {
  switch (state.phase) {
    case 'idle':
      return { text: 'Press Test, then say something like “Hello FlexCrew, can you hear me?”', tone: 'info' };
    case 'listening':
      return { text: 'Listening… say something now.', tone: 'info' };
    case 'transcribing':
      return { text: 'Working out what you said…', tone: 'info' };
    case 'heard':
      return { text: `Your microphone works. FlexCrew heard: “${state.heard}”`, tone: 'ok' };
    case 'silent':
      return state.peakLevel >= MIC_TEST_SOUND_LEVEL
        ? {
            text: 'The microphone picked up sound but no words. Try speaking a little closer and more clearly, or check the language setting.',
            tone: 'warn',
          }
        : {
            text: 'Nothing was heard. Check that the right microphone is selected and isn’t muted, then try again.',
            tone: 'warn',
          };
    case 'error':
      return { text: state.error || 'The microphone test didn’t work.', tone: 'warn' };
  }
}
