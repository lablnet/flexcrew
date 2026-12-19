import type { CrewApprovalChoice, CrewCharacterId } from '@flexcrew/core/services/crew/index.js';
import type {
  GeminiLiveEvent,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  OpenAIRealtimeSessionInfo,
  ResolvedDictationBackend,
  ResolvedTtsBackend,
  ScreenShareSource,
  SynthesizeSpeechInput,
  SynthesizeSpeechOutput,
  TranscribeAudioInput,
  TranscribeAudioOutput,
  VoiceCallPhase,
  VoiceCapabilitiesSummary,
  VoiceDictationBackend,
  VoicePresenceSnapshot,
  VoiceTtsBackend,
} from '@flexcrew/core/services/voice/index.js';

export type {
  CrewApprovalChoice,
  CrewCharacterId,
  GeminiLiveEvent,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  OpenAIRealtimeSessionInfo,
  ResolvedDictationBackend,
  ResolvedTtsBackend,
  ScreenShareSource,
  SynthesizeSpeechInput,
  SynthesizeSpeechOutput,
  TranscribeAudioInput,
  TranscribeAudioOutput,
  VoiceCallPhase,
  VoiceCapabilitiesSummary,
  VoiceDictationBackend,
  VoicePresenceSnapshot,
  VoiceTtsBackend,
};

export type CrewActionType = 'start-call' | 'toggle-mute' | 'toggle-screen' | 'end-call' | 'open-settings' | 'stop-flex-pilot' | 'open-flex-pilot';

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
