import { derivePresenceMood, type PresenceMood, type VoiceCallPhase } from '@flexcrew/core/services/voice/index.js';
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

export function selectStatusDot(phase: VoiceCallPhase): StatusDotTone {
  if (phase === 'error') return 'error';
  if (phase === 'connecting') return 'connecting';
  return 'live';
}
