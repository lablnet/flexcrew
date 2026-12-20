/**
 * The desktop's Flex Pilot host: the window asks, the host decides. Every
 * request is re-checked here (the window is a renderer, not a trusted
 * caller); runs, lease owners and confirmation ids are made by the host.
 * Kept free of Electron so it is tested with fakes; `flexPilotRuntime.ts`
 * supplies the real pieces.
 */

import type { PilotController, PilotStartRequest, PilotStartResult, PilotView } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { pilotReadiness, type PilotReadiness, type PilotReadinessInput } from '@flexcrew/core/services/flexPilot/session/readiness.js';
import { startRequestProblem } from '@flexcrew/core/services/flexPilot/session/startRequest.js';
import { parseLiveToolCall } from '@flexcrew/core/services/voice/liveTools.js';
import type { PilotRunRecord } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import { addAppNote, EMPTY_PILOT_NOTES, removeAppNote, resetSummary, sameApp, setInstructions, type NotesChange, type PilotNotes } from '@flexcrew/core/services/flexPilot/notes/pilotNotes.js';
import { EMPTY_PILOT_MEMORY, forgetEntry, memoryIsEmpty, rememberTask, type MemoryChange, type PilotMemory } from '@flexcrew/core/services/flexPilot/memory/pilotMemory.js';
import { removeRoutine, renameRoutine, routineToRun, saveRoutine, type PilotRoutine, type PilotRoutinePlan, type RoutinesChange } from '@flexcrew/core/services/flexPilot/routines/pilotRoutines.js';
import { externalPilotRequest } from '@flexcrew/core/services/flexPilot/session/externalRequest.js';
import { remoteStatusOf } from '@flexcrew/core/services/flexPilot/remote/remoteProtocol.js';
import type { RemotePilotPort } from '@flexcrew/core/services/flexPilot/remote/remoteServer.js';
import { abortableDelay } from '@flexcrew/core/utils/async/abortableDelay.js';
import type { FlaggedStep } from '@flexcrew/core/services/flexPilot/safety/flaggedSteps.js';
import { addTask, EMPTY_TASK_BOOK, nextQueued, removeTask, type BookChange, type BookTask, type TaskBook } from '@flexcrew/core/services/flexPilot/tasks/taskBook.js';
import type { FlexPilotUsage } from '../../shared/types/flexPilotBar.js';
import { plainLine } from '@flexcrew/core/utils/text/plainLine.js';
import type { PilotPace } from '@flexcrew/core/services/flexPilot/pacing.js';

/** Longest confirmation id the window may name; the host's own ids are far shorter. */
const MAX_ID_CHARS = 128;

export type FlexPilotSteerResult = { ok: true } | { ok: false; reason: string };

/** `early`: a yes that came the moment the question appeared, ignored (the question stays open). */
export type FlexPilotAnswerResult = 'accepted' | 'early' | 'stale' | 'unknown' | 'invalid';

/** Where past runs are kept (a private file in the desktop host). */
export interface PilotHistoryPort {
  list(): PilotRunRecord[];
  find(id: string): PilotRunRecord | null;
  clear(): void;
}

/** Where the user's instructions and app notes are kept. */
export interface PilotNotesPort {
  read(): PilotNotes;
  write(notes: PilotNotes): void;
}

export type FlexPilotNotesResult = { ok: true; notes: PilotNotes } | { ok: false; reason: string };

/** Where the record of flagged steps is kept. */
export interface PilotFlaggedPort {
  list(): FlaggedStep[];
  clear(): void;
}

/** Where saved routines are kept. */
export interface PilotRoutinesPort {
  list(): PilotRoutine[];
  write(routines: readonly PilotRoutine[]): void;
}

/** Where the memory of the user's recent tasks is kept. */
export interface PilotMemoryPort {
  read(): PilotMemory;
  write(memory: PilotMemory): void;
}

/** What the host is given besides the controller; each part is optional, for tests and other hosts. */
export interface FlexPilotHostParts {
  history?: PilotHistoryPort;
  notes?: PilotNotesPort;
  /** The facts readiness is decided from. */
  probe?: () => Promise<PilotReadinessInput>;
  /** The speed chosen in Settings, for a run that names none. */
  pace?: () => PilotPace;
  /** Why spoken words should not start a task (not meant for Flex Pilot), or null; absent: never asked. */
  spokenProblem?: (text: string) => Promise<string | null>;
  memory?: PilotMemoryPort;
  /** Whether memory is on in Settings; absent: off. */
  memoryOn?: () => boolean;
  flagged?: PilotFlaggedPort;
  /** What Flex Pilot has spent; absent: nothing is shown. */
  usage?: () => FlexPilotUsage;
  routines?: PilotRoutinesPort;
  /** The routine finished run `id` offered, kept by the host from the run's own events; null otherwise. */
  candidate?: (id: string) => PilotRoutinePlan | null;
  /** The clock memory entries and routines are stamped with. */
  now?: () => number;
}

export interface FlexPilotHost {
  state(): PilotView | null;
  /** A task from the bar; `spoken: true` when the user said it, so it is first checked as meant for Flex Pilot. */
  start(request: unknown): Promise<PilotStartResult>;
  stop(): Promise<void>;
  answer(id: unknown, approved: unknown): FlexPilotAnswerResult;
  /** The user's pointer or focus is on question `id` (true) or left it (false): its countdown stands still meanwhile. */
  hold(id: unknown, holding: unknown): void;
  /** The user's words added to the running task `id`. */
  steer(id: unknown, text: unknown): FlexPilotSteerResult;
  /** A live call's `flex_pilot` call: runs the task and returns, when it ends, JSON for the model. */
  callTask(task: unknown, mode: unknown, app: unknown): Promise<string>;
  /** A live call's `flex_pilot_stop` call. */
  callStop(): Promise<string>;
  /** The call ended: the run it started stops; a run started in the app goes on. */
  callEnded(): Promise<void>;
  /** Whether Flex Pilot can work here, and what to fix when it cannot. */
  readiness(): Promise<PilotReadiness>;
  /** Past runs, newest first. */
  history(): PilotRunRecord[];
  clearHistory(): void;
  notes(): PilotNotes;
  setInstructions(text: unknown): FlexPilotNotesResult;
  addAppNote(app: unknown, text: unknown): FlexPilotNotesResult;
  removeAppNote(app: unknown, index: unknown): FlexPilotNotesResult;
  /** Clear the instructions and every app note; says what was cleared. */
  resetNotes(): { notes: PilotNotes; summary: string };
  /**
   * What programs on this computer may ask over the local connection: like a live call's tasks,
   * never Take over, never remembered, and questions are answered in the bar.
   */
  remote: RemotePilotPort;
  usage(): FlexPilotUsage;
  /** Tasks waiting after the one running now: the user's queued tasks and the planner's suggestions. */
  tasks(): readonly BookTask[];
  /** Queue a task from the bar (started at once when nothing runs). Never Take over. */
  queueTask(request: unknown): Promise<PilotStartResult | BookChange>;
  /** Start a waiting task now with the mode and app the bar has chosen (a suggestion only starts this way). */
  startTask(id: unknown, request: unknown): Promise<PilotStartResult>;
  removeTask(id: unknown): BookChange;
  /** The planner suggested a task (`task add`): it is listed, never started by itself. */
  taskSuggested(text: string): void;
  /** Steps the safety rules flagged, newest first. */
  flaggedSteps(): FlaggedStep[];
  clearFlaggedSteps(): void;
  /** Saved routines, newest first. */
  routines(): PilotRoutine[];
  /** Save what finished run `id` did as routine `name`; the steps are the host's own, never the window's. */
  saveRoutine(id: unknown, name: unknown): RoutinesChange;
  removeRoutine(name: unknown): RoutinesChange;
  renameRoutine(name: unknown, newName: unknown): RoutinesChange;
  /** What Flex Pilot remembers of the user's recent tasks. */
  memory(): PilotMemory;
  forgetMemory(kind: unknown, index: unknown): MemoryChange;
  /** Forget everything; says whether there was anything. */
  clearMemory(): { memory: PilotMemory; summary: string };
  /** Plan a past run's task again in Dry-run: it never acts, whatever mode the run had. */
  replay(id: unknown): PilotStartResult;
  dispose(): Promise<void>;
}

/** Longest summary a call is told; the model reads it aloud. */
const MAX_CALL_SUMMARY_CHARS = 500;

const NO_HISTORY: PilotHistoryPort = { list: () => [], find: () => null, clear: () => undefined };
const NO_NOTES: PilotNotesPort = { read: () => EMPTY_PILOT_NOTES, write: () => undefined };
const NO_MEMORY: PilotMemoryPort = { read: () => EMPTY_PILOT_MEMORY, write: () => undefined };
const NO_ROUTINES: PilotRoutinesPort = { list: () => [], write: () => undefined };

/**
 * Why routine `plan` cannot run as asked, or null. A routine acts, so it runs in the background
 * or in Take over; Take over needs the user's consent for the routine's own app.
 */
function routineRunProblem(plan: PilotRoutinePlan, request: PilotStartRequest): string | null {
  if (request.mode !== 'background' && request.mode !== 'drive') return 'a routine acts: choose In the background or Take over to run it';
  if (request.mode === 'drive' && (!plan.app || !request.app || !sameApp(plan.app, request.app))) {
    return plan.app ? `aim the bar at ${plan.app} to run this routine in Take over` : 'this routine works on the whole screen; run it in the background';
  }
  return null;
}

export function createFlexPilotHost(
  controller: Pick<PilotController, 'view' | 'start' | 'stop' | 'answer' | 'hold' | 'steer' | 'dispose' | 'finished'>,
  parts: FlexPilotHostParts = {},
): FlexPilotHost {
  const runs = parts.history ?? NO_HISTORY;
  const kept = parts.notes ?? NO_NOTES;
  const saved = parts.routines ?? NO_ROUTINES;
  const now = parts.now ?? Date.now;
  /** Apply one change to the saved routines; every argument is checked by the core rules. */
  const changeRoutines = (result: RoutinesChange): RoutinesChange => {
    if (result.ok) saved.write(result.routines);
    return result;
  };
  const remembered = parts.memory ?? NO_MEMORY;
  /**
   * A task the user started in the bar (typed or spoken) is remembered when memory is on. Never a
   * live call's task (the model wrote it) or a replay (it was remembered when first given).
   */
  const remember = (task: string): void => {
    if (parts.memoryOn?.() !== true) return;
    try {
      remembered.write(rememberTask(remembered.read(), task, now()));
    } catch {
      // A memory that cannot be written must not get in the way of the run.
    }
  };
  /** Apply one change to the notes on disk; every argument is checked by the core rules. */
  const change = (apply: (notes: PilotNotes) => NotesChange): FlexPilotNotesResult => {
    const result = apply(kept.read());
    if (result.ok) kept.write(result.notes);
    return result;
  };
  /** Tasks waiting to run; kept while the app runs. */
  let book: TaskBook = EMPTY_TASK_BOOK;
  /**
   * Start a run and, when it ends, the user's next queued task (a suggestion never starts by
   * itself). A queued task that is refused stays in the list for the user to see.
   */
  const launch = (request: Parameters<typeof controller.start>[0]): PilotStartResult => {
    const started = controller.start(request);
    if (started.started) void controller.finished(started.id)?.then(() => setTimeout(startNext, 0), () => setTimeout(startNext, 0));
    return started;
  };
  const startNext = (): void => {
    const next = nextQueued(book);
    if (!next || controller.view()) return;
    const started = launch({ task: next.title, mode: next.mode, app: next.app, pace: parts.pace?.() });
    if (started.started) {
      const taken = removeTask(book, next.id);
      if (taken.ok) book = taken.book;
    }
  };
  /** The run a live call started, so ending the call stops that run and no other. */
  let callRun: string | null = null;
  return {
    state: () => controller.view(),
    async start(request) {
      if (typeof request !== 'object' || request === null || Array.isArray(request)) return { started: false, reason: 'invalid request' };
      // Only the known fields travel on: nothing else from the window reaches the run.
      const { task, mode, app, driveConsent, pace, spoken } = request as Record<string, unknown>;
      const start = { task, mode, app, driveConsent, pace: pace ?? parts.pace?.() } as PilotStartRequest;
      // Checked first, so a refused request costs no model call; only a real `true` counts as spoken.
      const problem = startRequestProblem(start);
      if (problem) return { started: false, reason: problem };
      if (spoken === true && parts.spokenProblem) {
        const unmeant = await parts.spokenProblem(start.task.trim());
        if (unmeant) return { started: false, reason: unmeant };
      }
      // "run <name>" runs a saved routine: its own request and app, replayed step by step.
      const routine = routineToRun(saved.list(), start.task);
      if (routine) {
        const why = routineRunProblem(routine.plan, start);
        if (why) return { started: false, reason: why };
      }
      const started = routine
        ? launch({ ...start, task: routine.plan.request, app: routine.plan.app, routine: routine.plan })
        : launch(start);
      if (started.started) remember(start.task);
      return started;
    },
    stop: () => controller.stop(),
    answer(id, approved) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS || typeof approved !== 'boolean') return 'invalid';
      return controller.answer(id, approved);
    },
    hold(id, holding) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS || typeof holding !== 'boolean') return;
      controller.hold(id, holding);
    },
    steer(id, text) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS) return { ok: false, reason: 'invalid request' };
      return controller.steer(id, text);
    },
    async callTask(task, mode, app) {
      // Checked again here with the same rules as the window: a call never asks for Drive or consent.
      const call = parseLiveToolCall('flex_pilot', { task, mode, app });
      if (call.tool !== 'pilot') return JSON.stringify({ ok: false, error: call.tool === 'invalid' ? call.error : 'invalid request' });
      const started = launch({ task: call.task, mode: call.mode, app: call.app, pace: parts.pace?.() });
      if (!started.started) return JSON.stringify({ ok: false, error: started.reason });
      callRun = started.id;
      try {
        const result = await controller.finished(started.id);
        if (!result) return JSON.stringify({ ok: false, error: 'the task ended before it could report' });
        return JSON.stringify({ ok: true, status: result.status, summary: plainLine(result.summary, MAX_CALL_SUMMARY_CHARS), steps: result.commands });
      } finally {
        if (callRun === started.id) callRun = null;
      }
    },
    async callStop() {
      await controller.stop();
      return JSON.stringify({ ok: true });
    },
    async callEnded() {
      const run = controller.view();
      if (callRun && run?.id === callRun) await controller.stop();
    },
    async readiness() {
      if (!parts.probe) return pilotReadiness({ platform: 'darwin', privateMode: false, helper: false, permissions: null, model: null });
      return pilotReadiness(await parts.probe());
    },
    notes: () => kept.read(),
    setInstructions: (text) => change((notes) => setInstructions(notes, text)),
    addAppNote: (app, text) => change((notes) => addAppNote(notes, app, text)),
    removeAppNote: (app, index) => change((notes) => removeAppNote(notes, app, index)),
    resetNotes() {
      const summary = resetSummary(kept.read());
      kept.write(EMPTY_PILOT_NOTES);
      return { notes: EMPTY_PILOT_NOTES, summary };
    },
    remote: {
      async run(task, mode, app) {
        // Checked again with the same rules as every request from outside the bar.
        const request = externalPilotRequest({ task, mode, app });
        if (!request.ok) return { started: false, reason: request.error };
        return launch({ task: request.task, mode: request.mode, app: request.app, pace: parts.pace?.() });
      },
      status: (id) => remoteStatusOf(id, controller.view(), id ? runs.find(id) : null),
      async wait(id, timeoutMs, signal) {
        const done = controller.finished(id);
        if (done) {
          const stop = new AbortController();
          const cancel = () => stop.abort();
          signal.addEventListener('abort', cancel, { once: true });
          await Promise.race([done.catch(() => undefined), abortableDelay(timeoutMs, stop.signal)]);
          stop.abort();
          signal.removeEventListener('abort', cancel);
        }
        return remoteStatusOf(id, controller.view(), runs.find(id));
      },
      stop: () => controller.stop(),
    },
    usage: () => parts.usage?.() ?? { todayUsd: 0, dailyLimitUsd: null, lastTask: null },
    tasks: () => book.tasks,
    async queueTask(request) {
      if (typeof request !== 'object' || request === null || Array.isArray(request)) return { ok: false, reason: 'invalid request' };
      const { task, mode, app } = request as Record<string, unknown>;
      // Checked like any task from the bar; a task that can start now simply starts.
      const problem = startRequestProblem({ task, mode, app } as PilotStartRequest);
      if (problem) return { ok: false, reason: problem };
      if (!controller.view()) return this.start({ task, mode, app });
      const added = addTask(book, { title: task as string, origin: 'user', mode: mode as PilotStartRequest['mode'], app: typeof app === 'string' && app.trim() ? app.trim() : null });
      if (added.ok) book = added.book;
      return added;
    },
    async startTask(id, request) {
      const task = book.tasks.find((t) => t.id === id);
      if (!task) return { started: false, reason: 'that task is no longer in the list' };
      if (typeof request !== 'object' || request === null || Array.isArray(request)) return { started: false, reason: 'invalid request' };
      // The bar's own choice of mode, app and consent: the task's words are all that is reused.
      const { mode, app, driveConsent } = request as Record<string, unknown>;
      const started = await this.start({ task: task.title, mode, app, driveConsent });
      if (started.started) {
        const taken = removeTask(book, task.id);
        if (taken.ok) book = taken.book;
      }
      return started;
    },
    removeTask(id) {
      const removed = removeTask(book, id);
      if (removed.ok) book = removed.book;
      return removed;
    },
    taskSuggested(text) {
      const added = addTask(book, { title: text, origin: 'model', mode: 'background', app: controller.view()?.app ?? null });
      if (added.ok) book = added.book;
    },
    flaggedSteps: () => parts.flagged?.list() ?? [],
    clearFlaggedSteps: () => parts.flagged?.clear(),
    routines: () => saved.list(),
    saveRoutine(id, name) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS) return { ok: false, reason: 'invalid request' };
      const plan = parts.candidate?.(id) ?? null;
      if (!plan) return { ok: false, reason: 'that task can no longer be saved as a routine' };
      return changeRoutines(saveRoutine(saved.list(), name, plan, now()));
    },
    removeRoutine: (name) => changeRoutines(removeRoutine(saved.list(), name)),
    renameRoutine: (name, newName) => changeRoutines(renameRoutine(saved.list(), name, newName)),
    memory: () => remembered.read(),
    forgetMemory(kind, index) {
      const result = forgetEntry(remembered.read(), kind, index);
      if (result.ok) remembered.write(result.memory);
      return result;
    },
    clearMemory() {
      const summary = memoryIsEmpty(remembered.read()) ? 'There was nothing to forget.' : 'Flex Pilot forgot your recent tasks and preferences.';
      remembered.write(EMPTY_PILOT_MEMORY);
      return { memory: EMPTY_PILOT_MEMORY, summary };
    },
    history: () => runs.list(),
    clearHistory: () => runs.clear(),
    replay(id) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS) return { started: false, reason: 'invalid request' };
      const record = runs.find(id);
      if (!record) return { started: false, reason: 'that task is no longer in the history' };
      // A replay never inherits what the run was allowed to do: it only plans, and asks for nothing.
      return launch({ task: record.task, mode: 'dry-run', app: record.app, pace: parts.pace?.() });
    },
    dispose: () => controller.dispose(),
  };
}
