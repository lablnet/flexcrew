/**
 * What the rest of the app (the Desktop Crew, the presence flow) is told about a Flex Pilot run:
 * a short status, whether it waits for the user, and the app it works in. Pure and Node-free;
 * the host feeds it the controller's events and passes the result on.
 */

import type { PilotHostEvent, PilotView } from '../desktop/pilotController.js';
import { PILOT_NAME } from '../product.js';
import { plainLine } from '../../../utils/text/plainLine.js';
import type { PilotPhase } from './pilotSession.js';

const PHASE_LABELS: Readonly<Record<PilotPhase, string>> = {
  idle: 'Ready',
  listening: 'Listening',
  thinking: 'Looking at the screen',
  working: 'Working',
  confirming: 'Waiting for you',
  paused: 'Paused',
  done: 'Finished',
  error: 'Stopped by a problem',
};

/** A run's phase in plain words. */
export function pilotPhaseLabel(phase: PilotPhase): string {
  return PHASE_LABELS[phase] ?? phase;
}

/** Phases in which a run is going on and the Crew shows it. */
const SHOWN_PHASES: ReadonlySet<PilotPhase> = new Set(['listening', 'thinking', 'working', 'confirming', 'paused']);

/** Longest app name in a status line; it comes from the user or a model. */
const MAX_APP_CHARS = 40;

export interface PilotPresence {
  /** One line, e.g. "Flex Pilot: Working in Notes". */
  status: string;
  /** The same without the product name, e.g. "Working in Notes": for places that already show it. */
  activity: string;
  /** A question waits in the app (it is answered there, never from the Crew). */
  waiting: boolean;
}

/** The run as the presence flow last heard of it. */
export interface PilotPresenceState {
  view: PilotView | null;
  /** Ids of the questions that are open now. */
  questions: readonly string[];
}

export const EMPTY_PILOT_PRESENCE: PilotPresenceState = { view: null, questions: [] };

/** Follow one controller event. Lines and spoken text change nothing here. */
export function reducePilotPresence(state: PilotPresenceState, event: PilotHostEvent): PilotPresenceState {
  switch (event.type) {
    case 'state':
      // A new run starts with no open questions.
      return { view: event.view, questions: state.view?.id === event.view.id ? state.questions : [] };
    case 'confirm':
      return state.questions.includes(event.id) ? state : { ...state, questions: [...state.questions, event.id] };
    case 'confirm-ended':
      return { ...state, questions: state.questions.filter((id) => id !== event.id) };
    case 'finished':
      return EMPTY_PILOT_PRESENCE;
    default:
      return state;
  }
}

/** What to show for the run now; null when none is going on. */
export function pilotPresence(state: PilotPresenceState): PilotPresence | null {
  const { view } = state;
  if (!view || !SHOWN_PHASES.has(view.phase)) return null;
  const waiting = state.questions.length > 0 || view.phase === 'confirming';
  const app = view.app ? plainLine(view.app, MAX_APP_CHARS) : '';
  const doing = waiting ? 'Waiting for your answer' : pilotPhaseLabel(view.phase);
  const activity = `${doing}${app && !waiting ? ` in ${app}` : ''}`;
  return { status: `${PILOT_NAME}: ${activity}`, activity, waiting };
}
