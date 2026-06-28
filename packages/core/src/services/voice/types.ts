import type { AgentMode } from '../../types/agent.js';
import type { ProviderId } from '../settings/types.js';

/** User preference for how voice dictation transcribes microphone audio. */
export type VoiceDictationBackend = 'auto' | 'local' | 'openai' | 'gemini' | 'compatible' | 'browser';

/** User preference for which engine powers Interactive Call Mode. */
export type VoiceCallEnginePreference = 'auto' | 'cascade' | 'pinned';

/** Resolved runtime engine for an active voice call. */
export type VoiceCallEngine = 'openai-realtime' | 'gemini-live' | 'cascade';

/** User preference for Cascade-mode speech synthesis. */
export type VoiceTtsBackend = 'auto' | 'local' | 'openai' | 'compatible' | 'system';

/**
 * Resolved dictation backend. `'none'` means the user explicitly chose a backend
 * that is not usable right now; callers must surface that instead of silently
 * switching to another (possibly cloud) provider.
 */
export type ResolvedDictationBackend = Exclude<VoiceDictationBackend, 'auto'> | 'none';

/** Resolved TTS backend. `'none'` has the same meaning as for dictation. */
export type ResolvedTtsBackend = Exclude<VoiceTtsBackend, 'auto'> | 'none';

/** Built-in animated Desktop Crew companion IDs plus custom uploaded avatar. */
export type CrewCharacterId = 'spark' | 'bolt' | 'hoot' | 'sprout' | 'custom';

/** Lifecycle phase of an interactive voice call. */
export type VoiceCallPhase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'tool_running'
  | 'awaiting_approval'
  | 'speaking'
  | 'error'
  | 'ending';

/** Unified mood driving both the Call Orb and the floating Desktop Crew companion. */
export type PresenceMood =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'tool_running'
  | 'awaiting_approval'
  | 'speaking'
  | 'done'
  | 'error';

/** OS permission states for microphone, camera, and screen recording. */
export type MediaAccessState = 'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown';

export interface MediaPermissionStatus {
  microphone: MediaAccessState;
  camera: MediaAccessState;
  screen: MediaAccessState;
}

/** Screen or window entry returned by desktop screen-share source enumeration. */
export interface ScreenShareSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnailDataUrl: string;
  appIconDataUrl?: string;
}

/** Live media capture toggles during a voice call. */
export interface VoiceMediaState {
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  screenSourceName?: string;
  visionSupported: boolean;
}

/** Explicit, call-scoped engine resolution (never mutates the user's chat model). */
export interface VoiceCallResolution {
  engine: VoiceCallEngine;
  provider: ProviderId;
  /** The user's active chat model (kept untouched in ModelPicker). */
  chatModel: string;
  /** The model actually handling voice audio (realtime voice model or chatModel in cascade). */
  voiceModel: string;
  /** Human-readable pill label shown in the Call header. */
  badgeLabel: string;
  reason: string;
  supportsRealtime: boolean;
  supportsVision: boolean;
  /** True when in Cascade mode AND the user also has OpenAI or Google configured for an explicit opt-in upgrade. */
  canOfferRealtimeUpgrade: boolean;
  realtimeUpgradeProviders: Array<'openai' | 'google'>;
}

/** Single live caption / transcript item displayed during a voice call. */
export interface VoiceTranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  text: string;
  final: boolean;
  timestamp: string;
}

/** Pending human-in-the-loop approval summary surfaced on Call UI and Desktop Crew. */
export interface PresenceApprovalSummary {
  id: string;
  type: string;
  details: string;
  /**
   * Host-computed: whether the Desktop Crew may answer this approval (allow once / deny). Derived in
   * Electron main from `canAnswerFromCrew` and whether `details` was shown untruncated; renderers can
   * never set it, and the host re-checks the policy when the Crew answers.
   */
  crewCanAnswer: boolean;
}

/** Synchronized state snapshot broadcast from Electron main to Main Window and Desktop Crew. */
export interface VoicePresenceSnapshot {
  mood: PresenceMood;
  statusText: string;
  callActive: boolean;
  callPhase: VoiceCallPhase;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  /** Normalized 0..1 microphone RMS level. */
  inputLevel: number;
  /** Normalized 0..1 assistant speech output level. */
  outputLevel: number;
  activeMode: AgentMode;
  sessionName: string;
  modelLabel: string;
  crewCharacterId: CrewCharacterId;
  crewCustomAvatarDataUrl?: string;
  pendingApproval: PresenceApprovalSummary | null;
  lastReplyPreview?: string;
  /** Whether the Desktop Crew window is currently shown (host-owned, never set by renderers). */
  crewVisible: boolean;
  updatedAt: number;
}

/** Voice preferences subset read by core resolution helpers. */
export interface VoicePreferencesSubset {
  voiceDictationBackend: VoiceDictationBackend;
  voiceDictationLanguage: string;
  voiceCallEngine: VoiceCallEnginePreference;
  voicePinnedProvider: 'openai' | 'google';
  voiceRealtimeModel: string;
  voiceTtsBackend: VoiceTtsBackend;
  voicePreset: string;
}

/** Local offline speech-to-text readiness status reported to Settings. */
export interface LocalSttStatus {
  available: boolean;
  engine: 'onnx-whisper' | 'macos-speech' | 'windows-speech' | 'linux-speech' | 'whisper-cli' | 'whisper-python' | 'none';
  label: string;
  detail: string;
}

/** Local offline neural TTS readiness status reported to Settings. */
export interface LocalTtsStatus {
  available: boolean;
  engine: 'onnx-kokoro' | 'none';
  label: string;
  detail: string;
}

/** Summary of discovered/available voice capabilities across configured providers. */
export interface VoiceCapabilitiesSummary {
  activeModel: string;
  activeMode: AgentMode;
  callSupportedInMode: boolean;
  dictationBackend: ResolvedDictationBackend;
  ttsBackend: ResolvedTtsBackend;
  defaultCallResolution: VoiceCallResolution;
  configuredRealtimeProviders: Array<'openai' | 'google'>;
  discoveredRealtimeModels?: Partial<Record<'openai' | 'google', string[]>>;
  localStt?: LocalSttStatus;
  localTts?: LocalTtsStatus;
}
