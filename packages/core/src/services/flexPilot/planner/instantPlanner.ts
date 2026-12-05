/**
 * Exact phrases ("scroll down", "undo", "type hello") run without a model
 * call: on the first turn of a task, an instant command answers in place of
 * the planner, with its lines in the frame's pixels and a `done` after them.
 * Everything else goes to the planner it wraps. The lines still pass through
 * the plan runner, so the safety gate and the mode rules apply as to any
 * planner's lines.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import type { LineParserOptions } from '../grammar/lineParser.js';
import { quote } from '../grammar/text.js';
import { matchInstant, planInstant, type LastScroll } from '../instant/instantCommands.js';
import type { PlannerPort, PlanRequest } from './planRunner.js';
import type { StreamChunk } from './streamGuard.js';

/** A planner whose lines are read with per-turn parser options, like `ModelPlanner`. */
export interface ParsingPlanner extends PlannerPort {
  parserOptions(request: PlanRequest): LineParserOptions;
}

export interface InstantPlannerDeps {
  fallback: ParsingPlanner;
  platform: DesktopPlatform;
  /** The app the run works in; browser-only shortcuts need a known browser. */
  app: string | null;
  /** The frame's size in the pixels instant lines are written in; null without a frame. */
  size(frame: unknown): { width: number; height: number } | null;
  /** The last scroll on this computer and the time now, so "again" repeats it. */
  lastScroll?: () => LastScroll | null;
  now?: () => number;
}

export class InstantPlanner implements ParsingPlanner {
  /** The decision per request, so the parser and the plan always agree on who wrote the lines. */
  private readonly decided = new WeakMap<PlanRequest, readonly string[] | null>();

  constructor(private readonly deps: InstantPlannerDeps) {}

  parserOptions(request: PlanRequest): LineParserOptions {
    if (!this.linesFor(request)) return this.deps.fallback.parserOptions(request);
    const size = this.deps.size(request.frame);
    return { width: size?.width, height: size?.height, space: 'pixels', platform: this.deps.platform };
  }

  async *plan(request: PlanRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
    const lines = this.linesFor(request);
    if (!lines) return yield* this.deps.fallback.plan(request, signal);
    yield `${lines.join('\n')}\n`;
  }

  /** The instant lines for this request, or null when the planner must answer. */
  linesFor(request: PlanRequest): readonly string[] | null {
    if (this.decided.has(request)) return this.decided.get(request) ?? null;
    const lines = this.decide(request);
    this.decided.set(request, lines);
    return lines;
  }

  private decide(request: PlanRequest): readonly string[] | null {
    // Only the user's first words: later turns follow feedback the phrase cannot answer.
    if ((request.turn ?? 1) !== 1) return null;
    const intent = matchInstant(request.task, {
      platform: this.deps.platform,
      app: this.deps.app,
      lastScroll: this.deps.lastScroll?.() ?? null,
      now: this.deps.now?.(),
    });
    if (!intent) return null;
    const size = this.deps.size(request.frame);
    if (!size) return null;
    const plan = planInstant(intent, size.width, size.height);
    if (!plan.ok) return null;
    return [...plan.lines, `done ${quote(request.task.trim())}`];
  }
}
