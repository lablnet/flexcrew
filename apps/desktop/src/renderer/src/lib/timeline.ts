import type { TimelineTurn } from '@flexcrew/core/services/timeline/timeline.js';
import type { TurnChangeView } from '../../../shared/types/timeline.js';

/** Pure view rules of the Timeline. */

/** What a turn's row says about its files. */
export function turnFilesLabel(turn: TimelineTurn): string {
  if (turn.files === null) return 'Changes not recorded';
  if (turn.files.length === 0) return 'No file changes';
  return turn.files.length === 1 ? turn.files[0]! : `${turn.files.length} files`;
}

/** When the turn happened, in the user's locale; empty when it is not known. */
export function turnTime(turn: TimelineTurn, locale?: string): string {
  if (!turn.startedAt) return '';
  const date = new Date(turn.startedAt);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Why "Fork from here" is off for a turn, or null when it can be used. */
export function forkDisabledReason(turn: TimelineTurn, folderProblem: string | undefined, busy: boolean): string | null {
  if (busy) return 'Wait for the current task to finish.';
  return folderProblem ?? turn.forkProblem ?? null;
}

export function changeLabel(change: TurnChangeView): string {
  const kind = change.status === 'added' ? 'Added' : change.status === 'deleted' ? 'Deleted' : 'Changed';
  return `${kind} · +${change.additions} −${change.deletions}`;
}
