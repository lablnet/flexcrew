/**
 * What the banner says about a wake-up the agent set for itself. Pure: the component only draws this.
 */
import type { PendingWakeUp } from '@flexcrew/core/services/agent/wakeUps.js';

export interface WakeUpView {
  /** One line: when the agent continues. */
  title: string;
  /** The agent's note to itself, shortened; the full note is the tooltip. */
  note: string;
  fullNote: string;
}

const NOTE_CHARS = 120;

function clockTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * The banner for a pending wake-up, or null when there is none to show.
 *
 * @param wakeUp The chat's pending wake-up
 * @param now The current time in milliseconds
 */
export function wakeUpView(wakeUp: PendingWakeUp | null | undefined, now: number): WakeUpView | null {
  if (!wakeUp) return null;
  const due = new Date(wakeUp.dueAt).getTime();
  if (Number.isNaN(due)) return null;
  const minutes = Math.max(0, Math.ceil((due - now) / 60_000));
  const when = minutes <= 1 ? 'in about a minute' : `in ${minutes} minutes`;
  const at = clockTime(wakeUp.dueAt);
  const oneLine = wakeUp.note.replace(/\s+/g, ' ').trim();
  return {
    title: `FlexCrew will continue by itself ${when}${at ? ` (${at})` : ''}.`,
    note: oneLine.length > NOTE_CHARS ? `${oneLine.slice(0, NOTE_CHARS - 1)}…` : oneLine,
    fullNote: wakeUp.note,
  };
}
