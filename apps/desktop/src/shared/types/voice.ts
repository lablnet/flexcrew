import type {
  CrewApprovalChoice,
  CrewCharacterId,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  ResolvedDictationBackend,
  ResolvedTtsBackend,
  ScreenShareSource,
  VoiceCapabilitiesSummary,
  VoiceCallPhase,
  VoiceDictationBackend,
  VoicePresenceSnapshot,
  VoiceTtsBackend,
} from '@flexcrew/core/services/voice/index.js';

export type {
  CrewApprovalChoice,
  CrewCharacterId,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  ResolvedDictationBackend,
  ResolvedTtsBackend,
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
  /** Backend that produced the text. An unusable explicit choice (`'none'`) is reported as an error instead. */
  backend: Exclude<ResolvedDictationBackend, 'none'>;
}

export interface SynthesizeSpeechInput {
  text: string;
  voice?: string;
  /** Speaking speed override (the Settings preview passes the unsaved slider value); defaults to the saved setting. */
  rate?: number;
}

export interface SynthesizeSpeechOutput {
  /** Backend that produced the audio. An unusable explicit choice (`'none'`) is reported as an error instead. */
  backend: Exclude<ResolvedTtsBackend, 'none'>;
  audioBase64?: string;
  mimeType?: string;
  text: string;
  /** Speaking speed the renderer should use when it speaks `text` itself (no audio returned). */
  rate?: number;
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

/**
 * Wire payload of the `voice:presence-update` event. The custom avatar data URL can be large, so the
 * host includes it (with `avatarChanged: true`) only when it changed for that renderer. Preloads keep
 * the last avatar and merge it back, so renderer callbacks always receive a full `VoicePresenceSnapshot`.
 */
export type VoicePresenceWire = Omit<VoicePresenceSnapshot, 'crewCustomAvatarDataUrl'> & {
  avatarChanged?: true;
  crewCustomAvatarDataUrl?: string;
};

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
  /**
   * Allow once or deny the approval the Crew is showing. The host re-checks that `id` is the shown
   * approval and that its type is safe to answer from the Crew; otherwise the promise rejects.
   */
  resolveApproval: (id: string, choice: CrewApprovalChoice) => Promise<boolean>;
  onPresenceUpdate: (cb: (snapshot: VoicePresenceSnapshot) => void) => () => void;
}
