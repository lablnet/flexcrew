import type {
  CrewCharacterId,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  ScreenShareSource,
  VoiceCapabilitiesSummary,
  VoiceCallPhase,
  VoiceDictationBackend,
  VoicePresenceSnapshot,
  VoiceTtsBackend,
} from '@flexcrew/core/services/voice/index.js';

export type {
  CrewCharacterId,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  ScreenShareSource,
  VoiceCapabilitiesSummary,
  VoiceCallPhase,
  VoiceDictationBackend,
  VoicePresenceSnapshot,
  VoiceTtsBackend,
};

export interface TranscribeAudioInput {
  audioBase64: string;
  mimeType: string;
  language?: string;
}

export interface TranscribeAudioOutput {
  text: string;
  backend: Exclude<VoiceDictationBackend, 'auto'>;
}

export interface SynthesizeSpeechInput {
  text: string;
  voice?: string;
}

export interface SynthesizeSpeechOutput {
  backend: Exclude<VoiceTtsBackend, 'auto'>;
  audioBase64?: string;
  mimeType?: string;
  text: string;
}

export interface OpenAIRealtimeSessionInfo {
  ephemeralKey: string;
  model: string;
  voice: string;
  sdpExchangeUrl: string;
  expiresAt?: number;
}

export type GeminiLiveRendererEvent =
  | { type: 'ready' }
  | { type: 'audio'; pcm24kBase64: string }
  | { type: 'user-transcript'; text: string }
  | { type: 'assistant-transcript'; text: string }
  | { type: 'interrupted' }
  | { type: 'turn-complete' }
  | { type: 'tool-call'; callId: string; name: string; args: Record<string, unknown> }
  | { type: 'error'; message: string }
  | { type: 'closed' };

export type CrewActionType = 'start-call' | 'toggle-mute' | 'toggle-screen' | 'end-call' | 'open-settings';

export interface VoicePresencePatch {
  callActive?: boolean;
  callPhase?: VoiceCallPhase;
  callStatusText?: string;
  dictating?: boolean;
  micMuted?: boolean;
  cameraEnabled?: boolean;
  screenShareEnabled?: boolean;
  inputLevel?: number;
  outputLevel?: number;
  hasError?: boolean;
}

export interface CrewWindowApi {
  getState: () => Promise<{ visible: boolean; presence: VoicePresenceSnapshot }>;
  setInteractive: (interactive: boolean) => Promise<boolean>;
  moveBy: (dx: number, dy: number) => Promise<boolean>;
  snapPosition: () => Promise<boolean>;
  hide: () => Promise<{ visible: boolean }>;
  focusMain: () => Promise<boolean>;
  sendQuickPrompt: (text: string) => Promise<boolean>;
  transcribeAudio: (request: TranscribeAudioInput) => Promise<TranscribeAudioOutput>;
  triggerAction: (action: CrewActionType) => Promise<boolean>;
  onPresenceUpdate: (cb: (snapshot: VoicePresenceSnapshot) => void) => () => void;
}
