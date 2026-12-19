/**
 * Runs a saved routine (`routines/pilotRoutines.ts`): each turn it writes the routine's next step
 * as one line, naming the control by its number in this turn's table, so the step goes through
 * the plan runner, the safety gate and the app permissions like any planner's line. It hands the
 * task to the planner it wraps, for good, as soon as a step is a `plan` step, its control is not
 * exactly one enabled match on the screen, or the previous step did not run; the planner is told
 * how far the routine got and is asked to finish without repeating what worked.
 */

import type { LineParserOptions } from '../grammar/lineParser.js';
import { quote } from '../grammar/text.js';
import { elementName } from '../grammar/elements.js';
import type { PilotElements } from '../desktop/elementTable.js';
import { isSearchField, requestWord, type PilotRoutinePlan, type RoutineStep } from '../routines/pilotRoutines.js';
import { plainLine } from '../../../utils/text/plainLine.js';
import type { ParsingPlanner } from './instantPlanner.js';
import type { PlanRequest } from './planRunner.js';
import type { StreamChunk } from './streamGuard.js';

export interface RoutinePlannerDeps {
  routine: PilotRoutinePlan;
  fallback: ParsingPlanner;
  /** The frame's size in pixels and its control table; null without a frame. */
  size(frame: unknown): { width: number; height: number; elements?: PilotElements } | null;
}

type Decision = { lines: readonly string[] } | { handoff: PlanRequest };

export class RoutinePlanner implements ParsingPlanner {
  private readonly decided = new WeakMap<PlanRequest, Decision>();
  /** The next step to replay. */
  private next = 0;
  /** The line written for the step in flight, until the next turn shows it ran. */
  private pending: string | null = null;
  /** Why the planner took over; set once, then every turn goes to it. */
  private handedOff: string | null = null;

  constructor(private readonly deps: RoutinePlannerDeps) {}

  parserOptions(request: PlanRequest): LineParserOptions {
    const decision = this.decision(request);
    if ('handoff' in decision) return this.deps.fallback.parserOptions(decision.handoff);
    const size = this.deps.size(request.frame);
    return { width: size?.width, height: size?.height, space: 'pixels', elements: size?.elements };
  }

  async *plan(request: PlanRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
    const decision = this.decision(request);
    if ('handoff' in decision) return yield* this.deps.fallback.plan(decision.handoff, signal);
    yield `${decision.lines.join('\n')}\n`;
  }

  /** How many steps ran so far. */
  get completed(): number {
    return this.next;
  }

  private decision(request: PlanRequest): Decision {
    let decision = this.decided.get(request);
    if (!decision) {
      decision = this.decide(request);
      this.decided.set(request, decision);
    }
    return decision;
  }

  private decide(request: PlanRequest): Decision {
    if (this.pending !== null) {
      // The step ran only if its line is the latest confirmed command.
      if (request.confirmed?.at(-1) === this.pending) this.next += 1;
      else this.handOff('its last step did not run');
      this.pending = null;
    }
    const { steps } = this.deps.routine;
    if (this.handedOff === null) {
      const step = steps[this.next];
      if (!step) this.handOff('every step ran, but the task is not finished yet');
      else if (step.action === 'plan') this.handOff('the next step needs planning');
      else {
        const line = this.lineFor(step, request.frame);
        if (!line) this.handOff(`the next control, ${step.role ?? ''} "${plainLine(step.label ?? '', 80)}", is not clearly on the screen`);
        else {
          this.pending = line;
          const last = this.next === steps.length - 1;
          return { lines: last ? [line, `done ${quote(this.deps.routine.request)}`] : [line] };
        }
      }
    }
    return { handoff: { ...request, feedback: [...(request.feedback ?? []), this.handedOff!] } };
  }

  private handOff(why: string): void {
    if (this.handedOff !== null) return;
    const total = this.deps.routine.steps.length;
    this.handedOff = `Saved routine: ${this.next} of ${total} steps ran; ${why}. Look at the screen and finish the task without repeating the steps that ran.`;
  }

  /** The line for `step` on this frame, or null when its control is not exactly one enabled match. */
  private lineFor(step: RoutineStep, frame: unknown): string | null {
    if (step.action === 'open') return step.label ? `open ${quote(step.label)}` : null;
    const elements = this.deps.size(frame)?.elements;
    if (!elements || elements.truncated) return null;
    const matches = elements.entries.filter((e) => e.element.role === step.role && elementName(e.element) === step.label);
    if (matches.length !== 1) return null;
    const { n, element } = matches[0]!;
    if (element.enabled === false || element.dialog) return null;
    if (step.action === 'press') return `press #${n}`;
    if (step.action === 'focus') return `focus #${n}`;
    const word = requestWord(this.deps.routine.request, step.word);
    return word && isSearchField(element) ? `type #${n} ${quote(word)}` : null;
  }
}
