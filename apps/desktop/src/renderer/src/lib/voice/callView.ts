import {
  derivePresenceMood,
  type PresenceMood,
  type VoiceCallEngine,
  type VoiceCallPhase,
  type VoiceCallResolution,
  type VoiceTranscriptEntry,
} from '@flexcrew/core/services/voice/index.js';
import type { CallLevels } from './levelStore.js';

/** Pure view-model selectors for the call overlay, kept out of presentational components. */

export interface CallMoodInput {
  phase: VoiceCallPhase;
  agentProcessing: boolean;
  hasPendingApproval: boolean;
  activeToolLabel: string | null;
}

/** Mood shared by the call orb and the minimized call bar. */
export function selectCallMood(input: CallMoodInput): PresenceMood {
  return derivePresenceMood({
    callActive: true,
    callPhase: input.phase,
    dictating: false,
    agentProcessing: input.agentProcessing,
    hasPendingApproval: input.hasPendingApproval,
    activeToolLabel: input.activeToolLabel,
    recentCompletion: false,
    hasError: input.phase === 'error',
  });
}

/** Orb/avatar animation level: whichever side is louder. */
export function selectAudioLevel(levels: CallLevels): number {
  return Math.max(levels.input, levels.output);
}

export type MeterTone = 'speaking' | 'muted' | 'active' | 'idle';

export interface MeterView {
  label: string;
  tone: MeterTone;
  /** Bar heights in px, one per bar. */
  bars: number[];
}

/** Relative bar weights giving the waveform its rounded silhouette. */
const BAR_WEIGHTS = [0.38, 0.62, 0.85, 1, 0.92, 0.75, 1, 0.82, 0.58, 0.36] as const;
const ACTIVE_INPUT_LEVEL = 0.06;

/** Waveform meter view: shows the agent's voice while speaking, otherwise the microphone. */
export function selectMeterView(phase: VoiceCallPhase, micMuted: boolean, userSpeaking: boolean, levels: CallLevels): MeterView {
  const speaking = phase === 'speaking';
  const level = speaking ? Math.max(0.22, levels.output) : micMuted ? 0 : levels.input;
  const tone: MeterTone = speaking ? 'speaking' : micMuted ? 'muted' : level > ACTIVE_INPUT_LEVEL ? 'active' : 'idle';
  const label = speaking
    ? 'Agent Voice'
    : micMuted
      ? 'Mic Muted'
      : userSpeaking || levels.input > 0.08
        ? 'Mic Active'
        : 'Mic Ready';
  return { label, tone, bars: BAR_WEIGHTS.map((weight) => Math.max(4, Math.round(4 + level * 22 * weight))) };
}

export type StatusDotTone = 'error' | 'connecting' | 'live';

/** Header status dot tone for the current call phase. */
export function selectStatusDot(phase: VoiceCallPhase): StatusDotTone {
  if (phase === 'error') return 'error';
  if (phase === 'connecting') return 'connecting';
  return 'live';
}

/** Header badge text: the resolved engine's label, or a neutral placeholder while resolving. */
export function selectBadgeLabel(resolution: VoiceCallResolution | null): string {
  return resolution?.badgeLabel ?? 'Voice Call';
}

export type RealtimeProvider = 'openai' | 'google';

/** One row of the "Choose Call Engine" menu. `provider` is null for Cascade (the user's chat model). */
export interface CallEngineOption {
  engine: VoiceCallEngine;
  provider: RealtimeProvider | null;
  label: string;
  description: string;
  active: boolean;
}

const LIVE_VOICE_DESCRIPTION = 'Fast, natural conversation you can interrupt';

/**
 * Engine menu rows in a fixed order: Cascade always, then OpenAI and Gemini live voice
 * only when the user has that provider configured for a call-scoped upgrade.
 */
export function selectEngineOptions(resolution: VoiceCallResolution | null): CallEngineOption[] {
  const providers = resolution?.realtimeUpgradeProviders ?? [];
  const active = resolution?.engine;
  const options: CallEngineOption[] = [
    {
      engine: 'cascade',
      provider: null,
      label: 'My chat model',
      description: `${resolution?.chatModel ?? 'Your chat model'} listens and answers out loud`,
      active: active === 'cascade',
    },
  ];
  if (providers.includes('openai')) {
    options.push({
      engine: 'openai-realtime',
      provider: 'openai',
      label: 'OpenAI live voice',
      description: LIVE_VOICE_DESCRIPTION,
      active: active === 'openai-realtime',
    });
  }
  if (providers.includes('google')) {
    options.push({
      engine: 'gemini-live',
      provider: 'google',
      label: 'Gemini live voice',
      description: LIVE_VOICE_DESCRIPTION,
      active: active === 'gemini-live',
    });
  }
  return options;
}

/** Opt-in "Switch call to … Live" offer shown in the header, or null when none applies. */
export interface RealtimeUpgradeOffer {
  provider: RealtimeProvider;
  label: string;
}

export function selectRealtimeUpgrade(resolution: VoiceCallResolution | null): RealtimeUpgradeOffer | null {
  const provider = resolution?.canOfferRealtimeUpgrade ? resolution.realtimeUpgradeProviders[0] : undefined;
  if (!provider) return null;
  return { provider, label: provider === 'openai' ? 'OpenAI Live' : 'Gemini Live' };
}

/** Error banner content; `offerCascade` adds "Try Cascade" for call errors on a live-voice engine. */
export interface CallErrorView {
  message: string;
  offerCascade: boolean;
}

export function selectCallError(
  callError: string | null | undefined,
  mediaError: string | null | undefined,
  engine: VoiceCallEngine | undefined
): CallErrorView | null {
  const message = callError || mediaError;
  if (!message) return null;
  return { message, offerCascade: !!callError && engine !== 'cascade' };
}

/** Speaker heading for transcript rows and live captions. */
export function speakerLabel(role: VoiceTranscriptEntry['role']): string {
  if (role === 'user') return 'You';
  if (role === 'tool') return 'Workspace Tool';
  return 'FlexCrew';
}
