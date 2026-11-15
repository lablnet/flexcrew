import type { VoiceSetupAction } from '@flexcrew/core/services/voice/readiness.js';

/** Button text for each voice setup action (see core `services/voice/readiness.ts`). */
export const VOICE_SETUP_ACTION_LABELS: Record<VoiceSetupAction, string> = {
  'download-whisper': 'Download Whisper Tiny (75 MB)',
  'open-voice-settings': 'Open Voice settings',
};
