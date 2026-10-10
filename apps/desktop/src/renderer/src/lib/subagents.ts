/**
 * What the chat shows for its specialists (subagents): the live card of each in the transcript and
 * the pane that follows one. Pure: the components only draw this.
 */
import type { SubagentDetail, SubagentEntry } from '@flexcrew/core/types/subagent.js';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';

export type SubagentRowStatus = 'waiting' | 'running' | 'done' | 'failed';

/** Colour family of a role badge; the panel maps it to theme classes. */
export type SubagentTone = 'code' | 'explore' | 'review' | 'test' | 'default';

export interface SubagentRow {
  id: string;
  /** Badge text. */
  role: string;
  tone: SubagentTone;
  /** The subtask's name, or the start of its brief when it has none. */
  title: string;
  /** The full brief start, for the tooltip. */
  detail: string;
  status: SubagentRowStatus;
  statusText: string;
  /** Recent tool activity, oldest first; empty when there is nothing to expand. */
  recentTools: string[];
  /** It works in the background and has not ended, so the user can stop it. */
  canStop: boolean;
}

const ROLE_BADGES: Partial<Record<SubagentEntry['role'], { role: string; tone: SubagentTone }>> = {
  coding: { role: 'coding', tone: 'code' },
  research: { role: 'research', tone: 'explore' },
  explore: { role: 'explore', tone: 'explore' },
  review: { role: 'review', tone: 'review' },
  'test-runner': { role: 'test', tone: 'test' },
};

function statusOf(entry: SubagentEntry): SubagentRowStatus {
  if (entry.phase === 'idle') return 'waiting';
  if (entry.phase === 'running') return 'running';
  return entry.phase === 'done' ? 'done' : 'failed';
}

function statusText(entry: SubagentEntry, status: SubagentRowStatus): string {
  if (status === 'waiting') return 'Waiting for a free slot';
  if (status === 'running') return `${entry.background ? 'In the background · ' : ''}${entry.currentTool || 'Thinking…'}`;
  if (status === 'failed') return 'Stopped or failed';
  const steps = entry.toolCount ?? 0;
  return steps > 0 ? `Done · ${steps} ${steps === 1 ? 'step' : 'steps'}` : 'Done';
}

/** One specialist as a row: badge, title and what it is doing now. */
export function subagentRow(entry: SubagentEntry): SubagentRow {
  const badge = ROLE_BADGES[entry.role] ?? { role: entry.role, tone: 'default' as const };
  const status = statusOf(entry);
  return {
    id: entry.id,
    ...badge,
    title: entry.label || entry.task,
    detail: entry.task,
    status,
    statusText: statusText(entry, status),
    recentTools: entry.recentTools ?? [],
    canStop: !!entry.background && (status === 'running' || status === 'waiting'),
  };
}

/** The transcript label of a `spawn_subagent` call (core `toolActivityLabel`), with or without the subtask's name. */
const SPAWN_LABEL = 'Spawn subagent';
/** The label of a follow-up to a specialist (`message_subagent`); it runs the same specialist again. */
const MESSAGE_LABEL = 'Message subagent';

function isSpawnActivity(message: ChatMessage): boolean {
  return message.role === 'activity' && [SPAWN_LABEL, MESSAGE_LABEL].some((label) => message.content === label || message.content.startsWith(`${label} · `));
}

/**
 * Which specialist each "Spawn subagent" card of the current turn stands for, by the id of the
 * card's activity message.
 *
 * The transcript and the specialist list are two views of the same calls with no shared id, so
 * they are matched by what both carry: the subtask's name where the card shows one, and otherwise
 * the order the calls were made in. Only the current turn is linked: the list is emptied when a
 * turn starts, so an earlier turn's cards keep their plain result.
 */
export function linkSubagentCards(messages: readonly ChatMessage[], subagents: readonly SubagentEntry[]): Map<string, SubagentEntry> {
  let turnStart = 0;
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index].role === 'user') { turnStart = index + 1; break; }
  }
  const cards = messages.slice(turnStart).filter(isSpawnActivity);
  // Only specialists started by spawn_subagent have a card; other handoffs register under other ids.
  const unclaimed = subagents.filter((entry) => entry.id.startsWith('sub-'));
  const links = new Map<string, SubagentEntry>();
  const claim = (card: ChatMessage, index: number) => {
    if (index < 0) return;
    links.set(card.id, unclaimed[index]);
    unclaimed.splice(index, 1);
  };
  // The card shows at most the first 40 characters of the name.
  for (const card of cards) {
    claim(card, unclaimed.findIndex((entry) => !!entry.label && card.content === `${SPAWN_LABEL} · ${entry.label.slice(0, 40)}`));
  }
  for (const card of cards) {
    if (!links.has(card.id)) claim(card, unclaimed.length ? 0 : -1);
  }
  return links;
}

export interface SubagentPaneView {
  /** Every specialist of the turn, for the chooser. */
  rows: SubagentRow[];
  /** The one being shown, or null when the chat has none. */
  selected: SubagentRow | null;
  subtitle: string;
  /** The brief the specialist was given (its start). */
  brief: string;
  steps: Array<{ key: string; label: string; time: string }>;
  /** A note when earlier steps are no longer kept. */
  earlierSteps: string | null;
  /** Text the specialist is writing right now. */
  liveText: string;
  /** Its final report. */
  report: string | null;
  /** Whether the shown specialist is still waiting or working (keep following it). */
  following: boolean;
}

/** The specialist to show: the chosen one while it exists, else one that is working, else the newest. */
export function pickSubagent(subagents: readonly SubagentEntry[], chosen: string | undefined): SubagentEntry | null {
  return (
    subagents.find((entry) => entry.id === chosen) ??
    subagents.find((entry) => entry.phase === 'running') ??
    subagents.at(-1) ??
    null
  );
}

function clockTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * What the Specialists pane shows.
 *
 * @param subagents The chat's specialists of this turn
 * @param chosen The id the user picked, if any
 * @param detail The fetched activity; used only when it is the shown specialist's
 */
export function subagentPaneView(subagents: readonly SubagentEntry[], chosen: string | undefined, detail: SubagentDetail | null): SubagentPaneView {
  const rows = subagents.map(subagentRow);
  const entry = pickSubagent(subagents, chosen);
  const selected = entry ? subagentRow(entry) : null;
  const own = detail && entry && detail.entry.id === entry.id ? detail : null;
  const working = rows.filter((row) => row.status === 'running' || row.status === 'waiting').length;
  return {
    rows,
    selected,
    subtitle: rows.length === 0 ? 'None in this turn' : working > 0 ? `${working} working · ${rows.length} in this turn` : `${rows.length} finished`,
    brief: entry?.task ?? '',
    steps: (own?.steps ?? []).map((step, index) => ({ key: `${index}-${step.at}`, label: step.label, time: clockTime(step.at) })),
    earlierSteps: own && own.droppedSteps > 0 ? `${own.droppedSteps} earlier ${own.droppedSteps === 1 ? 'step is' : 'steps are'} no longer shown.` : null,
    liveText: own?.text ?? '',
    report: own?.report ?? null,
    following: !!selected && (selected.status === 'running' || selected.status === 'waiting'),
  };
}
