/**
 * The Flex Pilot session: what one pilot is doing, as a pure state machine.
 *
 * Phases follow the companion's states: idle, listening, thinking (planning),
 * working (acting), confirming (waiting for the user), paused, done, error.
 * Every request, pause and stop starts a new generation. Events from the
 * runner carry the generation they belong to, so a planner or executor that
 * is still finishing after Stop cannot move the session again: its events
 * are refused as stale.
 *
 * Rules that are security decisions live here, not in hosts:
 * - Drive needs consent, given for one target app; changing the app takes it back.
 * - The mode and the target app change only while nothing runs.
 * - A request while one runs is refused; a correction is Stop, then a request.
 */

import { isPilotMode, modeNeedsDriveConsent, type PilotMode } from '../modes.js';

export const PILOT_PHASES = ['idle', 'listening', 'thinking', 'working', 'confirming', 'paused', 'done', 'error'] as const;
export type PilotPhase = (typeof PILOT_PHASES)[number];

/** Who asked for a task; only a user's request carries user authority. */
export type TaskOrigin = 'user' | 'model' | 'routine';

export interface PilotTask {
  id: number;
  text: string;
  origin: TaskOrigin;
}

export interface PilotSessionState {
  readonly id: string;
  readonly generation: number;
  readonly phase: PilotPhase;
  readonly mode: PilotMode;
  /** Bundle id or name of the app the pilot works in; null = the whole screen. */
  readonly targetApp: string | null;
  /** Drive consent for `targetApp`. */
  readonly driveConsent: boolean;
  readonly task: PilotTask | null;
  readonly nextTaskId: number;
  /** Commands run for the current task. */
  readonly steps: number;
  /** Why the session is paused, done or in error (short, shown to the user). */
  readonly note: string;
}

export type PilotEvent =
  | { type: 'listen' }
  | { type: 'request'; text: string; origin: TaskOrigin }
  | { type: 'planned'; generation: number }
  /** The turn is over and the task goes on: plan again on a fresh look. */
  | { type: 'replan'; generation: number }
  | { type: 'step'; generation: number }
  | { type: 'confirm'; generation: number }
  | { type: 'answered'; generation: number }
  | { type: 'finished'; generation: number; ok: boolean; note?: string }
  | { type: 'pause'; reason: 'user' | 'takeover' }
  | { type: 'resume' }
  | { type: 'stop' }
  | { type: 'mode'; mode: PilotMode }
  | { type: 'target'; app: string | null }
  /** A Background task with no app adopts the app it opened: its steps go there from now on. */
  | { type: 'adopt'; app: string }
  | { type: 'consent'; app: string | null; given: boolean };

export type PilotRefusal = 'busy' | 'stale' | 'not_running' | 'drive_consent' | 'invalid' | 'empty_request';

export interface PilotTransition {
  state: PilotSessionState;
  /** Set when the event changed nothing and why. */
  refused?: PilotRefusal;
}

/** Busy phases: a turn runs and holds the session. */
const RUNNING: ReadonlySet<PilotPhase> = new Set(['thinking', 'working', 'confirming']);
export const MAX_REQUEST_CHARS = 4000;

export function isRunning(state: PilotSessionState): boolean {
  return RUNNING.has(state.phase);
}

export function createPilotSession(id: string, mode: PilotMode, targetApp: string | null = null): PilotSessionState {
  if (!id) throw new Error('pilot session needs an id');
  if (!isPilotMode(mode)) throw new Error(`unknown pilot mode: ${String(mode)}`);
  return Object.freeze({
    id,
    generation: 0,
    phase: 'idle',
    mode,
    targetApp,
    driveConsent: false,
    task: null,
    nextTaskId: 1,
    steps: 0,
    note: '',
  });
}

/** The session after `event`, or the same session and why it refused. */
export function pilotTransition(state: PilotSessionState, event: PilotEvent): PilotTransition {
  const next = (patch: Partial<PilotSessionState>): PilotTransition => ({ state: Object.freeze({ ...state, ...patch }) });
  const refuse = (refused: PilotRefusal): PilotTransition => ({ state, refused });
  const current = 'generation' in event ? event.generation === state.generation : true;

  switch (event.type) {
    case 'listen':
      return isRunning(state) ? refuse('busy') : next({ phase: 'listening' });
    case 'request': {
      if (isRunning(state)) return refuse('busy');
      const text = typeof event.text === 'string' ? event.text.trim() : '';
      if (!text) return refuse('empty_request');
      if (text.length > MAX_REQUEST_CHARS || !isOrigin(event.origin)) return refuse('invalid');
      if (modeNeedsDriveConsent(state.mode) && !state.driveConsent) return refuse('drive_consent');
      return next({
        generation: state.generation + 1,
        phase: 'thinking',
        task: { id: state.nextTaskId, text, origin: event.origin },
        nextTaskId: state.nextTaskId + 1,
        steps: 0,
        note: '',
      });
    }
    case 'planned':
      if (!current) return refuse('stale');
      return state.phase === 'thinking' ? next({ phase: 'working' }) : refuse('not_running');
    case 'replan':
      if (!current) return refuse('stale');
      return state.phase === 'working' || state.phase === 'thinking' ? next({ phase: 'thinking' }) : refuse('not_running');
    case 'step':
      if (!current) return refuse('stale');
      return state.phase === 'working' ? next({ steps: state.steps + 1 }) : refuse('not_running');
    case 'confirm':
      if (!current) return refuse('stale');
      return state.phase === 'working' || state.phase === 'thinking' ? next({ phase: 'confirming' }) : refuse('not_running');
    case 'answered':
      if (!current) return refuse('stale');
      return state.phase === 'confirming' ? next({ phase: 'working' }) : refuse('not_running');
    case 'finished':
      if (!current) return refuse('stale');
      if (!isRunning(state)) return refuse('not_running');
      return next({ phase: event.ok ? 'done' : 'error', note: shortNote(event.note) });
    case 'pause':
      // The runner's work is over either way: a new generation, so nothing it still sends counts.
      if (state.phase === 'paused') return refuse('not_running');
      return next({
        generation: state.generation + 1,
        phase: 'paused',
        note: event.reason === 'takeover' ? 'You took over' : 'Paused',
      });
    case 'resume':
      // Resuming does not continue a plan: it waits for a fresh request with a fresh look.
      return state.phase === 'paused' ? next({ phase: 'idle', note: '' }) : refuse('not_running');
    case 'stop':
      return next({ generation: state.generation + 1, phase: 'idle', task: null, steps: 0, note: '' });
    case 'mode':
      if (!isPilotMode(event.mode)) return refuse('invalid');
      if (isRunning(state)) return refuse('busy');
      return next({ mode: event.mode });
    case 'target':
      if (event.app !== null && (typeof event.app !== 'string' || !event.app.trim())) return refuse('invalid');
      if (isRunning(state)) return refuse('busy');
      // Consent was for one app.
      return next({ targetApp: event.app, driveConsent: event.app === state.targetApp && state.driveConsent });
    case 'adopt':
      // Only while a Background task runs without an app: it never moves a task off the app it was given.
      if (typeof event.app !== 'string' || !event.app.trim()) return refuse('invalid');
      if (!isRunning(state) || state.mode !== 'background' || state.targetApp !== null) return refuse('busy');
      return next({ targetApp: event.app.trim() });
    case 'consent':
      // Consent names the app it was given for; for another app it means nothing.
      if (event.app !== state.targetApp) return refuse('stale');
      if (isRunning(state) && event.given) return refuse('busy');
      return next({ driveConsent: event.given === true });
    default:
      return refuse('invalid');
  }
}

/** Holds one session, applies events and tells listeners about changes. */
export class PilotSessionMachine {
  private value: PilotSessionState;
  private readonly listeners = new Set<(state: PilotSessionState) => void>();

  constructor(initial: PilotSessionState) {
    this.value = initial;
  }

  get state(): PilotSessionState {
    return this.value;
  }

  /** Apply `event`; returns the refusal, if any. Listeners hear only real changes. */
  dispatch(event: PilotEvent): PilotRefusal | undefined {
    const { state, refused } = pilotTransition(this.value, event);
    if (refused) return refused;
    this.value = state;
    for (const listener of [...this.listeners]) {
      try {
        listener(state);
      } catch {
        // A failing listener must not stop the session or the other listeners.
      }
    }
    return undefined;
  }

  subscribe(listener: (state: PilotSessionState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function isOrigin(value: unknown): value is TaskOrigin {
  return value === 'user' || value === 'model' || value === 'routine';
}

function shortNote(note: unknown): string {
  return typeof note === 'string' ? note.trim().slice(0, 200) : '';
}
