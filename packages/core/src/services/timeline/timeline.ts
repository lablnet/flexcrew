/**
 * The timeline of a chat: one row per turn with the files that turn changed, the diff of a turn,
 * and the files as they were after a turn. Pure: it works from the chat's messages and the file
 * snapshots taken before each edit (`EditSnapshotStore`), matched by time.
 *
 * What it cannot know is said, not guessed: a turn from before turns were time-stamped has no
 * file list, files changed by shell commands are not snapshotted, and once old snapshots have
 * been dropped the state of earlier turns cannot be rebuilt (so forking from them is refused).
 */
import type { EditSnapshot } from '../agent/editSnapshotStore.js';

export const TIMELINE_LIMITS = { titleChars: 140, turns: 200, filesPerTurn: 200 } as const;

export interface TimelineMessage {
  getType(): string;
  id?: string;
  content: unknown;
  additional_kwargs?: Record<string, unknown>;
}

export type TurnFileStatus = 'added' | 'modified' | 'deleted';

export interface TimelineTurn {
  /** Position among the chat's turns, from 0. */
  index: number;
  /** Id of the user message that started the turn. */
  messageId?: string;
  /** First line of what the user wrote. */
  title: string;
  startedAt?: string;
  /** Files this turn changed with file tools; null when that is not known for this turn. */
  files: string[] | null;
  /** Why "fork from here" is not offered for this turn, if it is not. */
  forkProblem?: string;
}

export interface TurnFileChange {
  path: string;
  status: TurnFileStatus;
  before: string | null;
  after: string | null;
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(part => (part && typeof part === 'object' && (part as { type?: unknown }).type === 'text' ? String((part as { text?: unknown }).text ?? '') : '')).join('\n');
}

function titleOf(content: unknown): string {
  const line = textOf(content).split('\n').find(part => part.trim())?.trim() ?? '';
  return line.length > TIMELINE_LIMITS.titleChars ? `${line.slice(0, TIMELINE_LIMITS.titleChars - 1)}…` : line || '(no text)';
}

interface TurnSpan { index: number; messageIndex: number; messageId?: string; title: string; startedAt?: string }

/** The user messages of a chat, in order, as turns. */
function turnSpans(messages: readonly TimelineMessage[]): TurnSpan[] {
  const spans: TurnSpan[] = [];
  messages.forEach((message, messageIndex) => {
    if (message.getType() !== 'human') return;
    const stamp = message.additional_kwargs?.timestamp;
    spans.push({
      index: spans.length, messageIndex, messageId: message.id, title: titleOf(message.content),
      startedAt: typeof stamp === 'string' && !Number.isNaN(Date.parse(stamp)) ? stamp : undefined,
    });
  });
  return spans;
}

/** Preimages a snapshot holds: content before the edit, or null when the file did not exist. */
function preimages(snapshot: EditSnapshot): Array<[string, string | null]> {
  const missing = new Set(snapshot.missingFiles ?? []);
  const entries: Array<[string, string | null]> = [];
  for (const [file, content] of Object.entries(snapshot.files ?? {})) {
    // Old snapshots marked "did not exist" with an empty string.
    entries.push([file, snapshot.missingFiles === undefined && content === '' ? null : content]);
  }
  for (const file of missing) if (!entries.some(([name]) => name === file)) entries.push([file, null]);
  return entries;
}

/** The turn a snapshot belongs to: the last time-stamped turn that started at or before it. */
function turnOfSnapshot(spans: readonly TurnSpan[], snapshot: EditSnapshot): number {
  let found = -1;
  for (const span of spans) if (span.startedAt && span.startedAt <= snapshot.createdAt) found = span.index;
  return found;
}

export interface TimelineOptions {
  /** The snapshot store is full: older snapshots have been dropped. */
  snapshotsDropped: boolean;
}

/**
 * Why the files after a turn cannot be rebuilt, or undefined when they can. They can when every
 * snapshot made after that turn still exists, which is certain unless old snapshots were dropped.
 */
function forkProblem(spans: readonly TurnSpan[], turn: number, snapshots: readonly EditSnapshot[], options: TimelineOptions): string | undefined {
  const next = spans[turn + 1];
  // The last turn is the present: nothing to rebuild.
  if (!next) return undefined;
  if (spans.slice(turn + 1).some(span => !span.startedAt)) return 'This turn is from before FlexCrew recorded when turns happened, so its files cannot be rebuilt.';
  if (options.snapshotsDropped && (snapshots.length === 0 || snapshots[0]!.createdAt > next.startedAt!)) {
    return 'This turn is too far back: the file snapshots made after it are no longer kept.';
  }
  return undefined;
}

/** One row per turn, oldest first. */
export function buildTimeline(messages: readonly TimelineMessage[], snapshots: readonly EditSnapshot[], options: TimelineOptions): TimelineTurn[] {
  const spans = turnSpans(messages);
  const ordered = [...snapshots].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const files = new Map<number, Set<string>>();
  for (const snapshot of ordered) {
    const turn = turnOfSnapshot(spans, snapshot);
    if (turn < 0) continue;
    const set = files.get(turn) ?? new Set<string>();
    for (const [file] of preimages(snapshot)) if (set.size < TIMELINE_LIMITS.filesPerTurn) set.add(file);
    files.set(turn, set);
  }
  return spans.slice(-TIMELINE_LIMITS.turns).map(span => ({
    index: span.index, messageId: span.messageId, title: span.title, startedAt: span.startedAt,
    files: span.startedAt ? [...(files.get(span.index) ?? [])].sort() : null,
    forkProblem: forkProblem(spans, span.index, ordered, options),
  }));
}

/**
 * Files as they were right after `turn`, as corrections to what is on disk now: for every file a
 * later turn changed, its content before the first of those changes (null: it did not exist).
 */
export function filesAfterTurn(messages: readonly TimelineMessage[], snapshots: readonly EditSnapshot[], turn: number): Map<string, string | null> {
  const spans = turnSpans(messages);
  const state = new Map<string, string | null>();
  for (const snapshot of [...snapshots].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (turnOfSnapshot(spans, snapshot) <= turn) continue;
    for (const [file, content] of preimages(snapshot)) if (!state.has(file)) state.set(file, content);
  }
  return state;
}

/**
 * What one turn changed: each file before the turn's first edit and after its last one.
 * `readCurrent` returns a file's content on disk now (null when it does not exist).
 */
export function turnChanges(messages: readonly TimelineMessage[], snapshots: readonly EditSnapshot[], turn: number, readCurrent: (file: string) => string | null): TurnFileChange[] {
  const spans = turnSpans(messages);
  const before = new Map<string, string | null>();
  for (const snapshot of [...snapshots].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (turnOfSnapshot(spans, snapshot) !== turn) continue;
    for (const [file, content] of preimages(snapshot)) if (!before.has(file)) before.set(file, content);
  }
  const later = filesAfterTurn(messages, snapshots, turn);
  const changes: TurnFileChange[] = [];
  for (const [file, was] of before) {
    const after = later.has(file) ? later.get(file)! : readCurrent(file);
    if (was === after) continue;
    changes.push({ path: file, status: was === null ? 'added' : after === null ? 'deleted' : 'modified', before: was, after });
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

/** The chat's messages up to the end of `turn`: everything before the next turn's user message. */
export function historyThroughTurn<T extends TimelineMessage>(messages: readonly T[], turn: number): T[] {
  const spans = turnSpans(messages);
  if (!spans[turn]) throw new Error('That turn does not exist.');
  const next = spans[turn + 1];
  return messages.slice(0, next ? next.messageIndex : messages.length);
}
