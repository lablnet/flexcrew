import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { canStartIncognito } from '@flexcrew/core/services/session/incognito.js';

/** What the open chat is, as far as incognito cares. */
export interface IncognitoInput {
  mode: AgentMode;
  incognito: boolean;
  /** The chat has no messages yet. */
  empty: boolean;
  processing: boolean;
  /** The chat works on another machine (a new incognito chat would lose that machine). */
  remote: boolean;
}

export interface IncognitoView {
  /** The open chat is incognito. */
  active: boolean;
  /** An empty normal chat can be swapped for an incognito one. */
  canStart: boolean;
  /** An empty incognito chat can be swapped back for a normal one. */
  canLeave: boolean;
}

/**
 * Like Claude's ghost button: a chat becomes incognito before its first message, never after, so
 * nothing already said is ever affected. An empty incognito chat can be turned back the same way.
 */
export function incognitoView(input: IncognitoInput): IncognitoView {
  const fresh = input.empty && !input.processing;
  return {
    active: input.incognito,
    canStart: !input.incognito && fresh && !input.remote && canStartIncognito(input.mode),
    canLeave: input.incognito && fresh,
  };
}

export const INCOGNITO_COPY = {
  title: 'Incognito chat',
  notice: 'This chat isn’t saved to your history, and FlexCrew won’t remember anything from it. It ends when you leave it.',
  start: 'Start an incognito chat',
  leave: 'Turn off incognito',
  pill: 'Incognito',
  pillTitle: 'Not saved and not remembered. This chat ends when you open another one.',
} as const;
