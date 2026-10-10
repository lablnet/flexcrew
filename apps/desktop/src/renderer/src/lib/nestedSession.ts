/**
 * What a nested-chat card shows. The card's data is message text (a chat name and the title the
 * task was given), so everything else is looked up: whether the chat still exists, its current
 * title and what it is doing right now.
 */
import type { NestedSessionCardData } from '@flexcrew/core/services/sessions/nestedSession.js';
import type { SessionActivity } from '../../../shared/sessionActivity.js';

export type NestedSessionState = 'working' | 'waiting' | 'finished' | 'idle' | 'open' | 'gone';

export interface NestedSessionFacts {
  /** A saved chat has this name. */
  exists: boolean;
  /** The chat the main window shows. */
  openChat: string | undefined;
  activity: Pick<SessionActivity, 'running' | 'finished' | 'waiting'>;
  /** The chat's saved title, or '' when it has none. */
  savedTitle: string;
}

export interface NestedSessionView {
  title: string;
  state: NestedSessionState;
  /** Short status beside the title. */
  status: string;
  /** Whether the card opens the chat when clicked. */
  canOpen: boolean;
  /** Tooltip of the card. */
  hint: string;
}

const STATUS: Record<NestedSessionState, string> = {
  working: 'Working',
  waiting: 'Needs you',
  finished: 'Finished',
  idle: 'Nested chat',
  open: 'Open now',
  gone: 'No longer exists',
};

export function nestedSessionState(name: string, facts: NestedSessionFacts): NestedSessionState {
  const { activity } = facts;
  // A chat that is working may not be saved yet, so activity is asked before "does it exist".
  if (activity.waiting.some(item => item.sessionName === name)) return 'waiting';
  if (name === facts.openChat) return 'open';
  if (activity.running.includes(name)) return 'working';
  if (activity.finished.includes(name)) return 'finished';
  return facts.exists ? 'idle' : 'gone';
}

export function nestedSessionView(card: NestedSessionCardData, facts: NestedSessionFacts): NestedSessionView {
  const state = nestedSessionState(card.sessionName, facts);
  const canOpen = facts.exists && state !== 'open';
  return {
    title: facts.savedTitle || card.title,
    state,
    status: STATUS[state],
    canOpen,
    hint: canOpen ? 'Open this chat' : state === 'gone' ? 'This chat was deleted' : 'This chat is open',
  };
}
