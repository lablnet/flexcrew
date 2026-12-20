/**
 * Flex Pilot's task book: tasks waiting to run after the one running now. Pure and immutable,
 * free of Node imports; the host keeps one for the app's lifetime and the bar shows it.
 *
 * Who added a task decides what it may do:
 * - `user`: the user queued it in the bar; it starts by itself when its turn comes;
 * - `model`: the planner suggested it with `task add "..."`; it is only listed, and starts only
 *   when the user presses Start, so model text never becomes an instruction on its own.
 * Queued tasks never ask for Take over: its consent is given for one task in the bar.
 */

import { plainLine } from '../../../utils/text/plainLine.js';
import type { PilotMode } from '../modes.js';

export const TASK_BOOK_LIMITS = {
  /** Tasks waiting at once (queued and suggested). */
  open: 20,
  titleChars: 500,
} as const;

export type BookTaskOrigin = 'user' | 'model';

export interface BookTask {
  id: number;
  title: string;
  origin: BookTaskOrigin;
  /** How it runs: the mode and app chosen when it was queued (a suggestion takes them at Start). */
  mode: Exclude<PilotMode, 'drive'>;
  app: string | null;
}

export interface TaskBook {
  tasks: readonly BookTask[];
  nextId: number;
}

export const EMPTY_TASK_BOOK: TaskBook = { tasks: [], nextId: 1 };

export type BookChange = { ok: true; book: TaskBook; task: BookTask } | { ok: false; reason: string };

/** Add a task. A model's suggestion is kept as one plain line and never duplicates a waiting task. */
export function addTask(book: TaskBook, input: { title: string; origin: BookTaskOrigin; mode: PilotMode; app: string | null }): BookChange {
  if (input.mode === 'drive') return { ok: false, reason: 'Take over cannot wait in the list: start it yourself when you are ready' };
  const title = input.origin === 'model' ? plainLine(input.title, TASK_BOOK_LIMITS.titleChars) : input.title.trim();
  if (!title) return { ok: false, reason: 'say what the task is' };
  if (title.length > TASK_BOOK_LIMITS.titleChars) return { ok: false, reason: `keep a task under ${TASK_BOOK_LIMITS.titleChars} characters` };
  if (book.tasks.length >= TASK_BOOK_LIMITS.open) return { ok: false, reason: `at most ${TASK_BOOK_LIMITS.open} tasks can wait` };
  if (input.origin === 'model' && book.tasks.some((t) => t.title.toLowerCase() === title.toLowerCase())) return { ok: false, reason: 'already in the list' };
  const task: BookTask = { id: book.nextId, title, origin: input.origin, mode: input.mode, app: input.app };
  return { ok: true, book: { tasks: [...book.tasks, task], nextId: book.nextId + 1 }, task };
}

/** The book without task `id` (it started, or the user removed it). */
export function removeTask(book: TaskBook, id: unknown): BookChange {
  const task = book.tasks.find((t) => t.id === id);
  if (!task) return { ok: false, reason: 'that task is no longer in the list' };
  return { ok: true, book: { ...book, tasks: book.tasks.filter((t) => t !== task) }, task };
}

/** The user's queued task that starts by itself next; a model's suggestion never does. */
export function nextQueued(book: TaskBook): BookTask | null {
  return book.tasks.find((t) => t.origin === 'user') ?? null;
}
