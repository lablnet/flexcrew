/**
 * A whole task: planner turns on fresh looks at the screen until the task is
 * done, needs the user, is stuck, or runs out of turns or time.
 *
 * Each turn is one `PlanRunner.run`; between turns the runner looks at the
 * screen again (`ObservationPort`) and tells the planner what happened. A
 * claimed `done` after an action is checked by a step-done decider when one
 * is given: below the threshold the task goes on, or ends unverified.
 *
 * Stricter than a retry loop on purpose:
 * - any denial (a rule, or the user declining) ends the task: the planner
 *   does not get another turn to reach the same effect another way;
 * - the same actions on an unchanged screen twice in a row end it as stuck;
 * - Stop, pause or a new request ends it at once (generation check);
 * - words the user adds (steering) cut the current turn short and the next
 *   turn plans again from a fresh look, with the words added to the task.
 */

import { modePostsInput, type PilotMode } from '../modes.js';
import type { PilotSessionMachine, TaskOrigin } from '../session/pilotSession.js';
import type { PlanOutcome, PlanRunner } from './planRunner.js';
import type { PilotSteering } from './steering.js';
import { abortableDelay } from '../../../utils/async/abortableDelay.js';
import { plainLine } from '../../../utils/text/plainLine.js';

/** Longest reason a failed look gives the user. */
const LOOK_REASON_MAX = 160;

/** Why a look failed, as one short plain line for the result; null when the error says nothing. */
function lookFailure(error: unknown): { failed: string } | null {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error !== null ? (error as { message?: unknown }).message : undefined;
  const line = plainLine(message, LOOK_REASON_MAX);
  return line ? { failed: line } : null;
}

/** One look at the screen. `changes` counts screen changes since the session started. */
/** Told to the planner when its input did not change the screen. */
export const UNCHANGED_FEEDBACK =
  'The screen looks the same as before your last actions: they may not have landed, or the app has not caught up. Check the screenshot before repeating them.';

export interface Observation {
  frame: unknown;
  changes: number;
  /** Asked after input, and the screen still looked as before it when the wait ran out. */
  unchanged?: boolean;
}

export interface ObserveOptions {
  /** The turn before posted input: wait a moment for the screen to show it. */
  afterInput?: boolean;
}

export interface ObservationPort {
  /** A frame newer than the last action, or null when the screen is not available. */
  observe(signal: AbortSignal, options?: ObserveOptions): Promise<Observation | null>;
}

/** Scores 0..1 whether the latest screen shows the task done; null when it cannot tell. */
export interface StepDonePort {
  stepDone(task: string, summary: string, frame: unknown, signal: AbortSignal): Promise<number | null>;
}

export type TaskStatus = 'done' | 'asked' | 'unverified' | 'denied' | 'stuck' | 'max_turns' | 'timeout' | 'stopped' | 'error' | 'refused';

export interface TaskResult {
  status: TaskStatus;
  /** What was done, asked or went wrong, for the user. */
  summary: string;
  turns: number;
  commands: number;
}

export interface TaskLimits {
  maxTurns: number;
  maxMs: number;
  doneThreshold: number;
  /** How long a "not done yet" waits before the one second look, for an app still catching up. */
  settleMs: number;
}

/** A failed line and its error, and how many turns in a row ended on it. */
interface SameFailure {
  key: string;
  times: number;
}

/** The failure count after a turn that ended on `key`: one more when the turn before ended the same way. */
function countFailure(previous: SameFailure | null, key: string): SameFailure {
  return previous?.key === key ? { key, times: previous.times + 1 } : { key, times: 1 };
}

/** Turns in a row that may end on the same failed line with the same error before the task ends as stuck. */
export const MAX_SAME_FAILURES = 3;

export const DEFAULT_TASK_LIMITS: TaskLimits = { maxTurns: 6, maxMs: 120_000, doneThreshold: 0.5, settleMs: 800 };

export interface TaskRunnerDeps {
  session: PilotSessionMachine;
  planner: PlanRunner;
  observer: ObservationPort;
  verifier?: StepDonePort;
  now?: () => number;
  limits?: Partial<TaskLimits>;
  /** Words the user adds while the task runs; without it a task cannot be steered. */
  steering?: PilotSteering;
  /** The wait before a second look; tests pass their own. */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export class TaskRunner {
  private readonly limits: TaskLimits;
  private readonly now: () => number;

  constructor(private readonly deps: TaskRunnerDeps) {
    this.limits = { ...DEFAULT_TASK_LIMITS, ...deps.limits };
    this.now = deps.now ?? (() => performance.now());
    if (!(this.limits.maxTurns >= 1)) throw new Error('maxTurns must be at least 1');
  }

  /** Start and run a task. The session must be free; its outcome is also recorded on the session. */
  async run(text: string, origin: TaskOrigin, signal: AbortSignal): Promise<TaskResult> {
    const { session } = this.deps;
    const refused = session.dispatch({ type: 'request', text, origin });
    if (refused) return { status: 'refused', summary: refused, turns: 0, commands: 0 };
    const generation = session.state.generation;
    const task = session.state.task?.text ?? text;
    const mode = session.state.mode;
    const live = () => !signal.aborted && session.state.generation === generation;

    const result = await this.loop(task, mode, generation, live, signal);
    if (live() && result.status !== 'stopped') {
      const ok = result.status === 'done' || result.status === 'asked';
      session.dispatch({ type: 'finished', generation, ok, note: result.summary });
    }
    return live() ? result : { ...result, status: 'stopped' };
  }

  private async loop(task: string, mode: PilotMode, generation: number, live: () => boolean, signal: AbortSignal): Promise<TaskResult> {
    const { session, planner, observer, steering } = this.deps;
    const request = task;
    const started = this.now();
    const feedback: string[] = [];
    /** Kept across turns, bounded: the planner sees the latest only. */
    const notes: string[] = [];
    const confirmed: string[] = [];
    let commands = 0;
    /** Whether any turn of this task posted input: then a "done" is checked on the screen. */
    let acted = false;
    /** The turn before, and the one before that, for repeat detection. */
    let last: { actions: string[]; changes: number } | null = null;
    let before: string[] | null = null;
    let repeats = 0;
    /** Whether the turn before posted input, so this look waits for the screen to show it. */
    let lastTurnPosted = false;
    /** The failure the last turns ended on, and how many turns in a row ended on it. */
    let failure: SameFailure | null = null;
    const end = (status: TaskStatus, summary: string, turns: number): TaskResult => ({ status, summary, turns, commands });

    // A steered turn is given back (up to twice the limit), so late words still get turns.
    let budget = this.limits.maxTurns;
    for (let turn = 1; turn <= budget; turn++) {
      if (!live()) return end('stopped', 'stopped', turn - 1);
      if (this.now() - started > this.limits.maxMs) return end('timeout', 'the task took too long', turn - 1);
      const look = await observer.observe(signal, { afterInput: lastTurnPosted }).catch((error: unknown) => lookFailure(error));
      if (!live()) return end('stopped', 'stopped', turn - 1);
      if (!look || 'failed' in look) return end('error', look ? `the screen is not available: ${look.failed}` : 'the screen is not available', turn - 1);
      if (look.unchanged) feedback.push(UNCHANGED_FEEDBACK);

      // The last turn repeated the one before it on a screen that did not change.
      if (last && last.actions.length > 0) {
        const repeated = before !== null && same(before, last.actions) && look.changes === last.changes;
        repeats = repeated ? repeats + 1 : 0;
        if (repeats >= 2) return end('stuck', `the same actions did not change the screen: ${last.actions.join('; ').slice(0, 200)}`, turn - 1);
        if (repeats === 1) {
          feedback.push(`You wrote exactly the same actions as last turn and the screen did not change: ${last.actions.join('; ')}. Do something different, or say what is blocking you.`);
        }
      }
      if (turn > 1 && session.dispatch({ type: 'replan', generation })) return end('stopped', 'stopped', turn - 1);
      const added = steering?.take() ?? [];
      if (added.length > 0) {
        task = steering!.task(request);
        // Old repeat history belongs to the old plan.
        last = null;
        before = null;
        repeats = 0;
        feedback.push('The user changed the task while you worked (see the task). What you had planned and not yet done was cancelled; plan again from this screen.');
      }

      const turnSignal = steering ? steering.beginTurn(signal) : signal;
      const outcome = await planner.run(
        { task, mode, frame: look.frame, turn, maxTurns: budget, feedback: [...feedback], notes: [...notes], confirmed: [...confirmed] },
        turnSignal,
      );
      // Words added during this turn: whatever the turn ended with, plan again with them.
      if (live() && steering?.pending) {
        commands += outcome.ran;
        feedback.length = 0;
        lastTurnPosted = outcome.actions.length > 0 && modePostsInput(mode);
        keepLatest(confirmed, outcome.actions, KEPT_CONFIRMED);
        budget = Math.min(budget + 1, this.limits.maxTurns * 2);
        continue;
      }
      commands += outcome.ran;
      feedback.length = 0;
      lastTurnPosted = outcome.actions.length > 0 && modePostsInput(mode);
      keepLatest(notes, outcome.notes, KEPT_NOTES);
      keepLatest(confirmed, outcome.actions, KEPT_CONFIRMED);
      if (outcome.actions.length > 0) {
        acted = true;
        before = last?.actions ?? null;
        last = { actions: outcome.actions, changes: look.changes };
      }
      if (outcome.status !== 'failed') failure = null;
      switch (outcome.status) {
        case 'stopped':
          return end('stopped', 'stopped', turn);
        case 'denied':
          return end('denied', outcome.note, turn);
        case 'planner_failed':
          return end('error', `the planner failed: ${outcome.note}`, turn);
        case 'done': {
          const checked = await this.verify(task, outcome, mode, acted, signal);
          if (!live()) return end('stopped', 'stopped', turn);
          if (checked === 'ok') return end('done', outcome.note || 'done', turn);
          if (checked === 'unknown') return end('unverified', outcome.note || 'done', turn);
          if (turn === budget) return end('unverified', outcome.note || 'done', turn);
          feedback.push(checked);
          break;
        }
        case 'failed': {
          // The same line failing the same way again will not start working: say so, then stop.
          const key = `${outcome.failedLine ?? ''}\n${outcome.note}`;
          failure = countFailure(failure, key);
          const what = outcome.failedLine ? `${outcome.failedLine} failed: ${outcome.note}` : outcome.note;
          if (failure.times >= MAX_SAME_FAILURES) return end('stuck', `${what} (${failure.times} times in a row)`, turn);
          feedback.push(
            failure.times > 1
              ? `Your last turn stopped again the same way: ${what}. Doing it again will fail again; do something different, or say what is blocking you.`
              : `Your last turn stopped: ${what}. Look at the screen again and continue.`,
          );
          break;
        }
        case 'rejected':
        case 'diverged':
          feedback.push(`Your last turn stopped: ${outcome.note}. Look at the screen again and continue.`);
          break;
        case 'ended':
          if (mode === 'guide') return end('done', outcome.said.at(-1) ?? 'shown', turn);
          if (outcome.actions.length === 0 && outcome.said.length > 0) return end('asked', outcome.said.at(-1) as string, turn);
          if (outcome.note) feedback.push(outcome.note);
          break;
      }
    }
    return end('max_turns', `stopped after ${this.limits.maxTurns} turns without finishing`, this.limits.maxTurns);
  }

  /**
   * 'ok' when the screen shows the task done (or the task posted nothing, so there is nothing
   * to check), 'unknown' when the checker gave no verdict (the actions may have worked: no
   * reason to repeat them, but no claim either), otherwise feedback for the planner. A "not done"
   * is looked at once more after `settleMs`, since an app may still be catching up with the
   * last action; the wait is bounded and a stop cuts it short.
   */
  private async verify(task: string, outcome: PlanOutcome, mode: PilotMode, acted: boolean, signal: AbortSignal): Promise<'ok' | 'unknown' | string> {
    if (!this.deps.verifier || !acted || !modePostsInput(mode)) return 'ok';
    const first = await this.doneScore(task, outcome, signal);
    if (first === null) return 'unknown';
    if (first >= this.limits.doneThreshold) return 'ok';
    await (this.deps.wait ?? abortableDelay)(this.limits.settleMs, signal);
    if (signal.aborted) return 'unknown';
    const second = await this.doneScore(task, outcome, signal);
    if (second === null) return 'unknown';
    if (second >= this.limits.doneThreshold) return 'ok';
    return `The checker thinks the task is not done yet (p=${second.toFixed(2)}). Check the screen and continue.`;
  }

  /** The checker's 0..1 score on a fresh look, or null when there is no look or no valid answer. */
  private async doneScore(task: string, outcome: PlanOutcome, signal: AbortSignal): Promise<number | null> {
    const { verifier, observer } = this.deps;
    const look = await observer.observe(signal).catch(() => null);
    if (!look || !verifier) return null;
    let p: number | null = null;
    try {
      p = await verifier.stepDone(task, outcome.note, look.frame, signal);
    } catch {
      p = null;
    }
    return p === null || !Number.isFinite(p) || p < 0 || p > 1 ? null : p;
  }
}

function same(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Notes and confirmed commands kept between turns. */
const KEPT_NOTES = 20;
const KEPT_CONFIRMED = 50;

/** Append `added` to `list`, keeping only its newest `max` entries. */
function keepLatest(list: string[], added: readonly string[], max: number): void {
  list.push(...added);
  if (list.length > max) list.splice(0, list.length - max);
}
