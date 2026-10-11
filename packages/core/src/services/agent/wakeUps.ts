/**
 * Things an agent asks to be woken for later: a wake-up after some minutes ("check the deploy
 * again in ten minutes"), and a watch on a background command's output ("tell me when the server
 * prints it is ready"). Both are background work of the chat (`backgroundWork.ts`): when they are
 * due the chat's agent is told, and a host that wakes chats starts a turn for it.
 *
 * Both are bounded and end without a report when they are cancelled (the
 * user stopped the chat, or the chat was deleted). Time and file reads are
 * injected, so the rules are tested without waiting.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getTasksDir } from '../../paths/flexcrewPaths.js';
import { activeTasks } from '../tasks/activeTasks.js';
import { beginBackgroundWork, endBackgroundWork, reportFinishedWork, stopBackgroundWork } from './backgroundWork.js';

export const WAKE_UP_LIMITS = {
  minMinutes: 1,
  maxMinutes: 60,
  noteChars: 2_000,
  /** Watches one chat may have at once. */
  watchesPerChat: 3,
  watchTextChars: 200,
  minWatchSeconds: 5,
  maxWatchSeconds: 1_800,
  defaultWatchSeconds: 300,
  /** How often a watched command's output is read. */
  watchPollMs: 500,
  /** Bytes of new output read per poll; a command that prints faster is read over several polls. */
  watchChunkBytes: 256 * 1024,
} as const;

export interface WakeUpClock {
  setTimeout(action: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemClock: WakeUpClock = {
  setTimeout: (action, ms) => {
    const timer = setTimeout(action, ms);
    // A pending wake-up must not keep the app from quitting.
    timer.unref?.();
    return timer;
  },
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/** A wake-up that has not fired yet, as a host shows it. */
export interface PendingWakeUp {
  id: string;
  /** When it fires, as an ISO time. */
  dueAt: string;
  /** The agent's note to itself. */
  note: string;
}

/** The one wake-up a chat can have pending, and its watches. */
const wakeUps = new Map<string, PendingWakeUp>();
const watches = new Map<string, Set<string>>();
let sequence = 0;
const nextId = (prefix: string) => `${prefix}_${Date.now()}_${++sequence}`;

export type WakeUpRefusal = { ok: false; reason: string };

/**
 * Wake the chat's agent after some minutes with its own note. A chat has one pending wake-up:
 * setting another replaces it.
 *
 * @param input The chat, the delay and the note the agent wrote to itself
 * @param clock Timers (injected in tests)
 * @param now The current time in milliseconds (injected in tests)
 */
export function scheduleWakeUp(input: { owner: string; minutes: number; note: string }, clock: WakeUpClock = systemClock, now: () => number = Date.now): { ok: true; id: string; replaced: boolean } | WakeUpRefusal {
  const note = input.note.trim();
  if (!Number.isFinite(input.minutes) || input.minutes < WAKE_UP_LIMITS.minMinutes || input.minutes > WAKE_UP_LIMITS.maxMinutes) {
    return { ok: false, reason: `Choose between ${WAKE_UP_LIMITS.minMinutes} and ${WAKE_UP_LIMITS.maxMinutes} minutes.` };
  }
  if (!note) return { ok: false, reason: 'Write a note to yourself: what to check and what to do next. It is all you will have when you are woken.' };
  if (note.length > WAKE_UP_LIMITS.noteChars) return { ok: false, reason: `Keep the note under ${WAKE_UP_LIMITS.noteChars} characters.` };

  const replaced = cancelWakeUp(input.owner);
  const wakeUp: PendingWakeUp = { id: nextId('wake'), dueAt: new Date(now() + input.minutes * 60_000).toISOString(), note };
  arm(input.owner, wakeUp, input.minutes * 60_000, clock);
  return { ok: true, id: wakeUp.id, replaced };
}

/** Start the timer of a wake-up and track it as the chat's background work. */
function arm(owner: string, wakeUp: PendingWakeUp, delayMs: number, clock: WakeUpClock): void {
  const { id, note } = wakeUp;
  const forget = () => {
    if (wakeUps.get(owner)?.id === id) wakeUps.delete(owner);
    persistWakeUps();
  };
  const controller = new AbortController();
  const timer = clock.setTimeout(() => {
    forget();
    endBackgroundWork(owner, id, { kind: 'reminder', title: 'wake-up', outcome: 'finished', text: note });
  }, Math.max(0, delayMs));
  controller.signal.addEventListener('abort', () => {
    clock.clearTimeout(timer);
    forget();
    endBackgroundWork(owner, id);
  }, { once: true });
  // The chat counts as working while it waits, so its host is kept and can be woken.
  beginBackgroundWork(owner, id, { controller });
  wakeUps.set(owner, wakeUp);
  persistWakeUps();
}

/** Where pending wake-ups are kept between runs of the app. Optional: without one they last only as long as the app runs. */
export interface WakeUpStore {
  load(): Record<string, PendingWakeUp>;
  save(pending: Record<string, PendingWakeUp>): void;
}

let wakeUpStore: WakeUpStore | null = null;

function persistWakeUps(): void {
  try {
    wakeUpStore?.save(Object.fromEntries(wakeUps));
  } catch {
    // The wake-up still fires while the app runs; only surviving a restart is lost.
  }
}

/**
 * Use a store for pending wake-ups and bring back what an earlier run left there: one that came
 * due while the app was closed is reported now, a later one is armed again for its original time.
 * The file can be damaged or edited by hand, so only well-formed entries within the limits are taken.
 *
 * @param next The store, or null to keep wake-ups in memory only
 * @param clock Timers (injected in tests)
 * @param now The current time in milliseconds (injected in tests)
 */
export function useWakeUpStore(next: WakeUpStore | null, clock: WakeUpClock = systemClock, now: () => number = Date.now): void {
  wakeUpStore = next;
  if (!next) return;
  let saved: Record<string, PendingWakeUp> = {};
  try {
    saved = next.load();
  } catch {
    return;
  }
  for (const [owner, wakeUp] of Object.entries(saved ?? {})) {
    const due = typeof wakeUp?.dueAt === 'string' ? Date.parse(wakeUp.dueAt) : Number.NaN;
    const valid = !!wakeUp && typeof wakeUp.id === 'string' && typeof wakeUp.note === 'string' && wakeUp.note.length <= WAKE_UP_LIMITS.noteChars && !Number.isNaN(due);
    if (!valid || wakeUps.has(owner)) continue;
    const delay = due - now();
    // Never armed for longer than a wake-up can be set for, whatever the file says.
    if (delay > WAKE_UP_LIMITS.maxMinutes * 60_000) continue;
    if (delay <= 0) reportFinishedWork(owner, { id: wakeUp.id, kind: 'reminder', title: 'wake-up', outcome: 'finished', text: wakeUp.note });
    else arm(owner, wakeUp, delay, clock);
  }
  persistWakeUps();
}

/** Cancel the chat's pending wake-up. True when there was one. */
export function cancelWakeUp(owner: string): boolean {
  const pending = wakeUps.get(owner);
  return !!pending && stopBackgroundWork(owner, pending.id);
}

/** The chat's wake-up that has not fired yet, or null. */
export function pendingWakeUp(owner: string): PendingWakeUp | null {
  return wakeUps.get(owner) ?? null;
}

/** Reads a command's output from a byte position. Injected in tests. */
export interface TaskOutputReader {
  /** New output from `position`, and the position after it. Null when the output cannot be read. */
  read(position: number): { text: string; position: number } | null;
  /** Whether the command is still running. */
  running(): boolean;
  /** The end of the output, for the report. */
  tail(): string;
}

/** The reader for a real background task: its log in the project's tasks folder. */
export function taskOutputReader(root: string, taskId: string): TaskOutputReader | null {
  const task = activeTasks.get(taskId);
  // Only a task this host knows, of this folder; the id is never used as a path on its own.
  if (!task || (task.root !== undefined && task.root !== root) || !/^[A-Za-z0-9._-]{1,100}$/.test(taskId) || taskId.includes('..')) return null;
  const file = path.join(getTasksDir(root), `${taskId}.log`);
  const readBytes = (from: number, most: number): { text: string; position: number } | null => {
    try {
      const stat = fs.lstatSync(file);
      if (!stat.isFile()) return null;
      const start = Math.min(Math.max(0, from), stat.size);
      const length = Math.min(stat.size - start, most);
      if (length === 0) return { text: '', position: start };
      const fd = fs.openSync(file, 'r');
      try {
        const buffer = Buffer.alloc(length);
        fs.readSync(fd, buffer, 0, length, start);
        return { text: buffer.toString('utf8'), position: start + length };
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return null;
    }
  };
  return {
    read: (position) => readBytes(position, WAKE_UP_LIMITS.watchChunkBytes),
    running: () => activeTasks.get(taskId)?.status === 'running',
    tail: () => {
      try { return readBytes(Math.max(0, fs.lstatSync(file).size - 4000), 4000)?.text ?? ''; } catch { return ''; }
    },
  };
}

/**
 * Wake the chat's agent when a background command prints a text, or when the time runs out.
 * A command that ends without printing it is not reported here: its own end is.
 *
 * @param input The chat, the command, the text to wait for and the time limit
 * @param reader The command's output
 * @param clock Timers (injected in tests)
 */
export function watchTaskOutput(
  input: { owner: string; taskId: string; command: string; text: string; seconds?: number },
  reader: TaskOutputReader,
  clock: WakeUpClock = systemClock,
): { ok: true; id: string; seconds: number } | WakeUpRefusal {
  const text = input.text;
  const seconds = input.seconds ?? WAKE_UP_LIMITS.defaultWatchSeconds;
  if (!text.trim() || text.length > WAKE_UP_LIMITS.watchTextChars) return { ok: false, reason: `Give the text to wait for, up to ${WAKE_UP_LIMITS.watchTextChars} characters.` };
  if (!Number.isFinite(seconds) || seconds < WAKE_UP_LIMITS.minWatchSeconds || seconds > WAKE_UP_LIMITS.maxWatchSeconds) {
    return { ok: false, reason: `Choose a time limit between ${WAKE_UP_LIMITS.minWatchSeconds} and ${WAKE_UP_LIMITS.maxWatchSeconds} seconds.` };
  }
  const ofChat = watches.get(input.owner) ?? new Set<string>();
  if (ofChat.size >= WAKE_UP_LIMITS.watchesPerChat) return { ok: false, reason: `This chat already has ${WAKE_UP_LIMITS.watchesPerChat} watches. Wait for one to report.` };
  if (!reader.running()) return { ok: false, reason: 'That command is not running any more. Read its output with get_background_task_output.' };

  const id = nextId('watch');
  const controller = new AbortController();
  let position = 0;
  // The text can be split across two reads: the end of what was read is kept and checked with the next part.
  let carry = '';
  let timer: unknown;
  let waited = 0;
  const done = (result?: Parameters<typeof endBackgroundWork>[2]) => {
    clock.clearTimeout(timer);
    ofChat.delete(id);
    endBackgroundWork(input.owner, id, result);
  };
  const report = (outcome: 'finished' | 'failed') => done({ kind: 'watch', title: input.command, outcome, text: reader.tail(), detail: text });
  const poll = () => {
    if (controller.signal.aborted) return;
    const next = reader.read(position);
    if (next) {
      position = next.position;
      const seen = carry + next.text;
      if (seen.includes(text)) return report('finished');
      carry = seen.slice(-(text.length - 1) || seen.length);
    }
    // It ended without printing the text: the command's own end tells the agent, with its output.
    if (!reader.running()) return done();
    waited += WAKE_UP_LIMITS.watchPollMs;
    if (waited >= seconds * 1000) return report('failed');
    timer = clock.setTimeout(poll, WAKE_UP_LIMITS.watchPollMs);
  };
  controller.signal.addEventListener('abort', () => done(), { once: true });
  ofChat.add(id);
  watches.set(input.owner, ofChat);
  beginBackgroundWork(input.owner, id, { controller });
  timer = clock.setTimeout(poll, 0);
  return { ok: true, id, seconds };
}

/** Cancel everything a chat asked to be woken for (the user stopped it). */
export function cancelWakeUpsFor(owner: string): void {
  cancelWakeUp(owner);
  for (const id of [...(watches.get(owner) ?? [])]) stopBackgroundWork(owner, id);
}
