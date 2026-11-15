import type { VoiceCapabilitiesSummary } from './types.js';

/**
 * Whether dictation or a voice call can work right now, decided before the microphone opens.
 *
 * Without this check the mic recorded happily and the "no speech-to-text backend" error came only
 * when the first phrase was sent for transcription, after the user had spoken (and lost) a whole
 * prompt. The host already reports what it can use (`voice:capabilities`), so the check is cheap.
 * Pure and Node-free: the renderer imports it.
 */

/** Something the user can do to make voice work, offered as a button beside the explanation. */
export type VoiceSetupAction = 'download-whisper' | 'open-voice-settings';

export interface VoiceSetupProblem {
  /** One or two plain sentences: what is missing and what each action does. */
  message: string;
  actions: VoiceSetupAction[];
}

type Capabilities = Pick<VoiceCapabilitiesSummary, 'dictationBackend' | 'defaultCallResolution' | 'callSupportedInMode'>;

const SPEECH_MISSING =
  'Voice input isn’t set up yet, so nothing would be heard. Download the free offline speech model (Whisper Tiny, about 75 MB), or add an OpenAI or Google Gemini key in Settings.';

/** Why dictation cannot start, or null when it can. */
export function dictationSetupProblem(capabilities: Pick<Capabilities, 'dictationBackend'>): VoiceSetupProblem | null {
  if (capabilities.dictationBackend !== 'none') return null;
  return { message: SPEECH_MISSING, actions: ['download-whisper', 'open-voice-settings'] };
}

/**
 * Why a call cannot start, or null when it can. A live call (OpenAI Realtime, Gemini Live) hears
 * the user itself; a call through the chat model needs speech-to-text first. Spoken replies are
 * optional (without them the replies are shown as text), so they never block a call.
 */
export function callSetupProblem(capabilities: Capabilities): VoiceSetupProblem | null {
  if (!capabilities.callSupportedInMode) {
    return { message: 'Voice calls aren’t available in this mode. Use the microphone to dictate instead.', actions: [] };
  }
  if (capabilities.defaultCallResolution.engine !== 'cascade') return null;
  return dictationSetupProblem(capabilities);
}
