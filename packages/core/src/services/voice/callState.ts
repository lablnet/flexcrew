import type { PresenceMood, VoiceCallPhase } from './types.js';

export interface CallMachineState {
  phase: VoiceCallPhase;
  statusText: string;
  error: string | null;
  /** Label of the workspace tool currently running, or null. Cleared on TOOL_END in any phase. */
  activeToolLabel: string | null;
  bargeInCount: number;
  /** Whether a tool is running, tracked independently of `phase` (speech may overlap it). */
  toolRunning: boolean;
  /** Whether an approval prompt is pending, tracked independently of `phase`. */
  approvalPending: boolean;
  /** Status label of the pending approval, restored when transient activity ends. */
  approvalLabel: string | null;
}

export type CallMachineEvent =
  | { type: 'START'; statusText?: string }
  /** Transport is ready. Only honoured while `connecting`; late duplicates are ignored. */
  | { type: 'CONNECTED' }
  /** Return to listening after a turn produced nothing to say (e.g. empty transcription). */
  | { type: 'LISTENING'; statusText?: string }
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
  toolRunning: false,
  approvalPending: false,
  approvalLabel: null,
};

const LISTENING_STATUS = "I'm listening — speak anytime…";

/** Phases in which the user's speech counts as interrupting the assistant. */
const INTERRUPTIBLE_PHASES: ReadonlySet<VoiceCallPhase> = new Set(['speaking', 'thinking', 'tool_running']);

/**
 * Phase to rest in once transient activity (speech, audio) stops: a pending approval
 * outranks a running tool, which outranks the given fallback.
 */
function restingState(
  state: CallMachineState,
  fallback: { phase: VoiceCallPhase; statusText: string }
): CallMachineState {
  if (state.approvalPending) {
    return { ...state, phase: 'awaiting_approval', statusText: state.approvalLabel ?? 'Needs your approval' };
  }
  if (state.toolRunning) {
    return { ...state, phase: 'tool_running', statusText: state.activeToolLabel ?? 'Working…' };
  }
  return { ...state, ...fallback };
}

/**
 * Pure finite-state reducer governing Interactive Call transitions and barge-in handling.
 *
 * Invariants: `idle` and `ending` accept only START/RESET, so late transport events can
 * never revive a finished call; `error` additionally accepts END and further ERRORs.
 * Tool and approval activity are tracked in their own fields, so overlapping speech
 * never leaves a stale tool label or loses track of a pending approval.
 */
export function reduceCallState(
  state: CallMachineState,
  event: CallMachineEvent
): CallMachineState {
  if (event.type === 'START') {
    return {
      ...INITIAL_CALL_STATE,
      phase: 'connecting',
      statusText: event.statusText ?? 'Connecting…',
    };
  }
  if (event.type === 'RESET') return INITIAL_CALL_STATE;
  if (state.phase === 'idle' || state.phase === 'ending') return state;

  if (state.phase === 'error') {
    if (event.type === 'END') return { ...state, phase: 'ending', statusText: 'Ending call…' };
    if (event.type === 'ERROR') return { ...state, error: event.message, statusText: event.message };
    return state;
  }

  switch (event.type) {
    case 'CONNECTED':
      if (state.phase !== 'connecting') return state;
      return { ...state, phase: 'listening', statusText: LISTENING_STATUS, error: null };
    case 'LISTENING':
      if (state.phase === 'connecting') return state;
      return restingState(state, { phase: 'listening', statusText: event.statusText ?? LISTENING_STATUS });
    case 'USER_SPEECH_START': {
      if (state.phase === 'connecting') return state;
      const interrupted = INTERRUPTIBLE_PHASES.has(state.phase);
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
      return restingState(state, {
        phase: 'thinking',
        statusText: event.statusText ?? 'Transcribing what you said…',
      });
    case 'THINKING':
      return restingState(state, { phase: 'thinking', statusText: event.statusText ?? 'Thinking…' });
    case 'TOOL_START': {
      const next = { ...state, toolRunning: true, activeToolLabel: event.label };
      if (state.approvalPending) return restingState(next, { phase: 'tool_running', statusText: event.label });
      return { ...next, phase: 'tool_running', statusText: event.label };
    }
    case 'TOOL_END': {
      const next = { ...state, toolRunning: false, activeToolLabel: null };
      if (state.phase !== 'tool_running') return next;
      return { ...next, phase: 'thinking', statusText: 'Thinking…' };
    }
    case 'APPROVAL_NEEDED': {
      const label = event.label ?? 'Needs your approval';
      return { ...state, approvalPending: true, approvalLabel: label, phase: 'awaiting_approval', statusText: label };
    }
    case 'APPROVAL_RESOLVED': {
      const next = { ...state, approvalPending: false, approvalLabel: null };
      if (state.phase !== 'awaiting_approval') return next;
      return restingState(next, { phase: 'thinking', statusText: 'Continuing…' });
    }
    case 'ASSISTANT_AUDIO_START':
      if (state.phase === 'connecting') return state;
      return { ...state, phase: 'speaking', statusText: 'Speaking…' };
    case 'ASSISTANT_AUDIO_END':
      if (state.phase !== 'speaking') return state;
      return restingState(state, { phase: 'listening', statusText: LISTENING_STATUS });
    case 'ERROR':
      return { ...state, phase: 'error', error: event.message, statusText: event.message };
    case 'END':
      return { ...state, phase: 'ending', statusText: 'Ending call…' };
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
  /** Flex Pilot is working on the screen / waits for the user in the app. */
  pilotWorking?: boolean;
  pilotWaiting?: boolean;
}

/**
 * Derive the unified visual mood shared between the main Call Orb and the floating Desktop Crew.
 */
export function derivePresenceMood(input: PresenceMoodInput): PresenceMood {
  if (input.hasPendingApproval || input.pilotWaiting || input.callPhase === 'awaiting_approval') {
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
  if (input.pilotWorking) return 'tool_running';
  if (input.agentProcessing) {
    return input.activeToolLabel ? 'tool_running' : 'thinking';
  }
  if (input.recentCompletion) return 'done';
  return 'idle';
}
