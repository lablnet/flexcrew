/**
 * Steering a running task: words the user adds while Flex Pilot works ("no, the other file",
 * "also attach the PDF"). Adding words cuts the current turn short, so nothing more of the old
 * plan is posted, and the next turn plans again from a fresh look with the words added to the
 * task. Pure, bounded, and per run: the controller owns one for each run.
 */

import { MAX_REQUEST_CHARS } from '../session/pilotSession.js';

/** Most additions one run keeps; the oldest are dropped first. */
export const MAX_STEERING_ADDITIONS = 6;

/** Why words cannot be added to a task, or null. Pure; the window uses it before asking. */
export function steeringProblem(text: unknown): string | null {
  if (typeof text !== 'string' || !text.trim()) return 'say what to change';
  if (text.trim().length > MAX_REQUEST_CHARS) return `that is longer than ${MAX_REQUEST_CHARS} characters`;
  return null;
}

export class PilotSteering {
  private waiting: string[] = [];
  private added: string[] = [];
  private turn: AbortController | null = null;

  /** Add the user's words. Returns why they cannot be added, or null. Cuts the current turn short. */
  add(text: unknown): string | null {
    const problem = steeringProblem(text);
    if (problem) return problem;
    const words = (text as string).trim();
    this.waiting.push(words);
    if (this.waiting.length > MAX_STEERING_ADDITIONS) this.waiting.shift();
    this.turn?.abort();
    return null;
  }

  /** Words added since the last call; also kept for the task text of later turns. */
  take(): string[] {
    const taken = this.waiting;
    this.waiting = [];
    this.added = [...this.added, ...taken].slice(-MAX_STEERING_ADDITIONS);
    return taken;
  }

  /** Whether words wait to be taken. */
  get pending(): boolean {
    return this.waiting.length > 0;
  }

  /** The task as the planner should see it: the user's request, then what they added. */
  task(original: string): string {
    if (this.added.length === 0) return original;
    return `${original}\nThe user then added (newest last; it wins over the request where they differ):\n${this.added.map((a) => `- ${a}`).join('\n')}`;
  }

  /** A turn that starts: a turn signal that ends with the run's signal or with added words. */
  beginTurn(run: AbortSignal): AbortSignal {
    const turn = new AbortController();
    if (run.aborted) turn.abort();
    else run.addEventListener('abort', () => turn.abort(), { once: true });
    if (this.pending) turn.abort();
    this.turn = turn;
    return turn.signal;
  }
}
