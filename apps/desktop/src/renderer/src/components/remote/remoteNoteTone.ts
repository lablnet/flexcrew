import type { RemoteNoteTone } from '../../hooks/useRemoteMachines.js';

/** Text colour of the note under a saved machine (a test result, a saved password), by tone. */
export const REMOTE_NOTE_TONE_CLASS: Record<RemoteNoteTone, string> = {
  info: 'text-subtle',
  ok: 'text-emerald-300',
  warning: 'text-amber-300',
};
