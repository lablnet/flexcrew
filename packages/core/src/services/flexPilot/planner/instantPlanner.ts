/**
 * Exact phrases ("scroll down", "undo", "type hello") run without a model
 * call: on the first turn of a task, an instant command answers in place of
 * the planner, with its lines in the frame's pixels and a `done` after them.
 * So does clicking or showing one control by name ("click Send", "where is the
 * search field") when the app's control table has a clear match: the line names
 * the control by its number (`press #N`), never a guessed place. Without a clear
 * match the planner model looks at the screenshot instead.
 * Everything else goes to the planner it wraps. The lines still pass through
 * the plan runner, so the safety gate and the mode rules apply as to any
 * planner's lines.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import type { LineParserOptions } from '../grammar/lineParser.js';
import { quote } from '../grammar/text.js';
import { matchInstant, planInstant, type LastScroll } from '../instant/instantCommands.js';
import { matchTarget, MATCH_THRESHOLD } from '../grounding/targetMatch.js';
import { namedTargetRequest } from '../grounding/targetRequest.js';
import type { PilotElements } from '../desktop/elementTable.js';
import { GRAMMAR_LIMITS } from '../grammar/verbs.js';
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
  /** The frame's size in the pixels instant lines are written in, and its control table; null without a frame. */
  size(frame: unknown): { width: number; height: number; elements?: PilotElements } | null;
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
    return { width: size?.width, height: size?.height, space: 'pixels', platform: this.deps.platform, elements: size?.elements };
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
    const size = this.deps.size(request.frame);
    if (!size) return null;
    if (!intent) return this.namedTarget(request, size.elements);
    const plan = planInstant(intent, size.width, size.height);
    if (!plan.ok) return null;
    return [...plan.lines, `done ${quote(request.task.trim())}`];
  }

  /** "click Send" or "where is the search field", when one listed control clearly matches. */
  private namedTarget(request: PlanRequest, elements: PilotElements | undefined): readonly string[] | null {
    const named = namedTargetRequest(request.task);
    if (!named || !elements) return null;
    // Clicking asks for a closer match than showing; Guide only ever shows.
    const press = named.action === 'press' && request.mode !== 'guide';
    const match = matchTarget(named.target, elements.entries, press ? PRESS_THRESHOLD : MATCH_THRESHOLD);
    if (!match) return null;
    const line = press ? `press #${match.entry.n}` : `point #${match.entry.n} ${quote(named.target.slice(0, GRAMMAR_LIMITS.maxPointChars))}`;
    return [line, `done ${quote(request.task.trim())}`];
  }
}

/** How close a name must match before it is clicked without asking the model. */
export const PRESS_THRESHOLD = 0.75;
