import type { PresenceMood, VoiceCallPhase } from './types.js';

export interface CallMachineState {
  phase: VoiceCallPhase;
  statusText: string;
  error: string | null;
  activeToolLabel: string | null;
  bargeInCount: number;
}

export type CallMachineEvent =
  | { type: 'START'; statusText?: string }
  | { type: 'CONNECTED' }
  | { type: 'USER_SPEECH_START' }
  | { type: 'USER_SPEECH_END'; statusText?: string }
  | { type: 'THINKING'; statusText?: string }
  | { type: 'TOOL_START'; label: string }
  | { type: 'TOOL_END' }
  | { type: 'APPROVAL_NEEDED'; label?: string }
  | { type: 'APPROVAL_RESOLVED' }
  | { type: 'ASSISTANT_AUDIO_START' }
  | { type: 'ASSISTANT_AUDIO_END' }
  | { type: 'ERROR'; message: string }
  | { type: 'END' }
  | { type: 'RESET' };

export const INITIAL_CALL_STATE: CallMachineState = {
  phase: 'idle',
  statusText: 'Ready',
  error: null,
  activeToolLabel: null,
  bargeInCount: 0,
};

/**
 * Pure finite-state reducer governing Interactive Call transitions and barge-in handling.
 */
export function reduceCallState(
  state: CallMachineState,
  event: CallMachineEvent
): CallMachineState {
  switch (event.type) {
    case 'START':
      return {
        phase: 'connecting',
        statusText: event.statusText ?? 'Connecting…',
        error: null,
        activeToolLabel: null,
        bargeInCount: 0,
      };
    case 'CONNECTED':
      return {
        ...state,
        phase: 'listening',
        statusText: "I'm listening — speak anytime…",
        error: null,
      };
    case 'USER_SPEECH_START': {
      if (state.phase === 'idle' || state.phase === 'ending') return state;
      const interrupted = state.phase === 'speaking' || state.phase === 'thinking';
      return {
        ...state,
        phase: 'listening',
        statusText: interrupted ? 'Hearing you (interrupted)…' : 'Hearing you…',
        error: null,
        bargeInCount: interrupted ? state.bargeInCount + 1 : state.bargeInCount,
      };
    }
    case 'USER_SPEECH_END':
      if (state.phase !== 'listening') return state;
      return {
        ...state,
        phase: 'thinking',
        statusText: event.statusText ?? 'Transcribing what you said…',
      };
    case 'THINKING':
      if (state.phase === 'idle' || state.phase === 'ending') return state;
      return {
        ...state,
        phase: 'thinking',
        statusText: event.statusText ?? 'Thinking…',
      };
    case 'TOOL_START':
      if (state.phase === 'idle' || state.phase === 'ending') return state;
      return {
        ...state,
        phase: 'tool_running',
        activeToolLabel: event.label,
        statusText: event.label,
      };
    case 'TOOL_END':
      if (state.phase !== 'tool_running') return state;
      return {
        ...state,
        phase: 'thinking',
        activeToolLabel: null,
        statusText: 'Thinking…',
      };
    case 'APPROVAL_NEEDED':
      if (state.phase === 'idle' || state.phase === 'ending') return state;
      return {
        ...state,
        phase: 'awaiting_approval',
        statusText: event.label ?? 'Needs your approval',
      };
    case 'APPROVAL_RESOLVED':
      if (state.phase !== 'awaiting_approval') return state;
      return {
        ...state,
        phase: 'thinking',
        statusText: 'Continuing…',
      };
    case 'ASSISTANT_AUDIO_START':
      if (state.phase === 'idle' || state.phase === 'ending') return state;
      return {
        ...state,
        phase: 'speaking',
        statusText: 'Speaking…',
      };
    case 'ASSISTANT_AUDIO_END':
      if (state.phase !== 'speaking') return state;
      return {
        ...state,
        phase: 'listening',
        statusText: "I'm listening — speak anytime…",
      };
    case 'ERROR':
      return {
        ...state,
        phase: 'error',
        error: event.message,
        statusText: event.message,
      };
    case 'END':
      return {
        ...state,
        phase: 'ending',
        statusText: 'Ending call…',
      };
    case 'RESET':
      return INITIAL_CALL_STATE;
    default:
      return state;
  }
}

export interface PresenceMoodInput {
  callActive: boolean;
  callPhase: VoiceCallPhase;
  dictating: boolean;
  agentProcessing: boolean;
  hasPendingApproval: boolean;
  activeToolLabel: string | null;
  recentCompletion: boolean;
  hasError: boolean;
}

/**
 * Derive the unified visual mood shared between the main Call Orb and the floating Desktop Crew.
 */
export function derivePresenceMood(input: PresenceMoodInput): PresenceMood {
  if (input.hasPendingApproval || input.callPhase === 'awaiting_approval') {
    return 'awaiting_approval';
  }
  if (input.callPhase === 'error' || input.hasError) {
    return 'error';
  }
  if (input.callActive) {
    if (input.callPhase === 'speaking') return 'speaking';
    if (input.callPhase === 'tool_running') return 'tool_running';
    if (input.callPhase === 'thinking' || input.callPhase === 'connecting') return 'thinking';
    return 'listening';
  }
  if (input.dictating) return 'listening';
  if (input.agentProcessing) {
    return input.activeToolLabel ? 'tool_running' : 'thinking';
  }
  if (input.recentCompletion) return 'done';
  return 'idle';
}
