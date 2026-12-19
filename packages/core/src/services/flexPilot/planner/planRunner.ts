/**
 * One planner turn: stream the planner's reply, turn each complete line into
 * a command, check it, and run it — while later lines are still arriving.
 *
 * The pieces are the ones the rest of Flex Pilot already defines:
 * `StreamGuard` (each streamed line once), `LineParser` (complete, validated
 * lines only), `modeRefusal` (Guide never acts), `SafetyGate` (rules, risk,
 * confirmation) and the session machine (generation and phase). The planner
 * and the executor are ports; nothing here touches the OS.
 *
 * Order and stopping:
 * - Every command is assessed as soon as its line is complete, so risk checks
 *   overlap the planner, but commands are finalized and run strictly in order.
 * - A denied command ends the turn: later lines depend on it.
 * - A rejected line ends the turn too: the plan after it was written for a
 *   screen the rejected action would have produced.
 * - The turn stops as soon as its generation is no longer current (Stop,
 *   pause, takeover) or the signal aborts; nothing is executed after that,
 *   and the planner stream is cancelled.
 * - Dry-run posts nothing: commands are only reported as shown.
 */

import { modePostsInput, modeRefusal, type PilotMode } from '../modes.js';
import { LineParser, type LineParserOptions } from '../grammar/lineParser.js';
import type { PilotCommand, ParsedLine } from '../grammar/types.js';
import type { AssessContext, ConfirmPort, SafetyGate } from '../safety/safetyGate.js';
import type { SafetyVerdict } from '../safety/verdict.js';
import type { PilotSessionMachine } from '../session/pilotSession.js';
import type { ActionMarks, ActionOutcome, ActionTiming, SessionClock } from '../timing/actionClocks.js';
import { StreamGuard, type StreamChunk } from './streamGuard.js';

/** What the planner is asked. Frames and elements are opaque here. */
export interface PlanRequest {
  task: string;
  mode: PilotMode;
  frame?: unknown;
  /** 1-based turn of the task, and the most it may take. */
  turn?: number;
  maxTurns?: number;
  /** Notes about the previous turn (what ran, what failed). */
  feedback?: readonly string[];
  /** The planner's own `note` lines from earlier turns. */
  notes?: readonly string[];
  /** Commands that ran in earlier turns, as written. */
  confirmed?: readonly string[];
}

/** A planner: the reply text as it streams. */
export interface PlannerPort {
  plan(request: PlanRequest, signal: AbortSignal): AsyncIterable<StreamChunk>;
}

/** The result of posting one command. `ok` means dispatched, not that the task advanced. */
export interface ExecuteResult {
  ok: boolean;
  error?: string;
  /** A policy or the user refused it: the task ends, as for a denied command. */
  denied?: boolean;
}

/** Posts one command to the OS (or draws it, in Guide). Must check the lease itself. */
export interface ExecutorPort {
  execute(command: PilotCommand, signal: AbortSignal): Promise<ExecuteResult>;
}

/** Verbs that only talk to the user or keep notes: the runner reports them, the executor never sees them. */
const MESSAGE_VERBS: ReadonlySet<string> = new Set(['say', 'note', 'task', 'done']);

/** Everything the runner reports while it works, in order. */
export type PlanEvent =
  | { type: 'command'; command: PilotCommand; outcome: ActionOutcome; verdict?: SafetyVerdict; error?: string }
  | { type: 'rejected'; raw: string; reason: string }
  | { type: 'message'; command: PilotCommand };

export type PlanStatus = 'done' | 'ended' | 'denied' | 'rejected' | 'failed' | 'stopped' | 'diverged' | 'planner_failed';

export interface PlanOutcome {
  status: PlanStatus;
  /** Commands posted (or, in dry-run, shown). */
  ran: number;
  /** The `done "…"` text, the refusal or the error. */
  note: string;
  /** Canonical lines of the commands that ran, in order (for repeat detection). */
  actions: string[];
  /** What the planner said to the user this turn (`say` lines). */
  said: string[];
  /** What the planner noted for later turns (`note` lines). */
  notes: string[];
  /** The line that failed, when the turn ended on a failed command. */
  failedLine?: string;
}

type Ending = Pick<PlanOutcome, 'status' | 'note' | 'failedLine'>;

export interface PlanRunnerDeps {
  planner: PlannerPort;
  executor: ExecutorPort;
  gate: SafetyGate;
  session: PilotSessionMachine;
  /** Asks the user; bound to the pilot and generation by the host (ConfirmationBroker.portFor). */
  confirm?: ConfirmPort;
  /** Where the line parser resolves elements and coordinates; per turn, since each look has its own size. */
  parser?: LineParserOptions | ((request: PlanRequest) => LineParserOptions);
  /** Context for each risk assessment (frame, targets, task text). */
  assessContext?: (command: PilotCommand, request: PlanRequest) => AssessContext;
  onEvent?: (event: PlanEvent) => void;
  /** Times each command (content-free) when given, on this clock. */
  clock?: SessionClock;
  /** When the frame of a turn was captured, on `clock`. */
  frameAt?: (request: PlanRequest) => number | undefined;
  onTiming?: (timing: ActionTiming) => void;
}

/** Most commands one turn may run; a longer plan is cut and the task looks again. */
export const MAX_COMMANDS_PER_TURN = 40;

export class PlanRunner {
  constructor(private readonly deps: PlanRunnerDeps) {}

  /** Run one planner turn for the session's current task. */
  async run(request: PlanRequest, signal: AbortSignal): Promise<PlanOutcome> {
    const { session } = this.deps;
    const generation = session.state.generation;
    if (session.state.phase !== 'thinking') return { status: 'stopped', ran: 0, note: 'no task is being planned', actions: [], said: [], notes: [] };

    const turn = new AbortController();
    const stopTurn = () => turn.abort();
    signal.addEventListener('abort', stopTurn, { once: true });
    const unsubscribe = session.subscribe((s) => {
      if (s.generation !== generation) stopTurn();
    });
    const current = () => !turn.signal.aborted && session.state.generation === generation;
    const state = new TurnState(this.deps, request, generation, current, turn);
    const lines = new LineStamps(this.deps.clock);
    lines.requested();

    try {
      const guard = new StreamGuard();
      const parser = new LineParser(typeof this.deps.parser === 'function' ? this.deps.parser(request) : this.deps.parser);
      try {
        for await (const chunk of this.deps.planner.plan(request, turn.signal)) {
          if (!current() || state.finished) break;
          const text = guard.feed(chunk);
          if (guard.diverged) {
            state.endInOrder({ status: 'diverged', note: guard.diverged });
            break;
          }
          if (text) state.accept(lines.received(text, parser.feed(text)));
        }
        if (current() && !state.finished) state.accept(lines.received('', parser.flush()));
      } catch (error) {
        if (current()) state.endInOrder({ status: 'planner_failed', note: errorName(error) });
      }
      const outcome = await state.settle();
      // A turn that ended by itself keeps its status; one cut short from outside was stopped.
      const live = !signal.aborted && session.state.generation === generation;
      return live || state.finished ? outcome : { ...outcome, status: 'stopped' };
    } finally {
      unsubscribe();
      signal.removeEventListener('abort', stopTurn);
      turn.abort(); // closes the planner stream if it is still open
    }
  }
}

/** One turn's queue: assess on arrival, finalize and run in order. */
class TurnState {
  private chain: Promise<void> = Promise.resolve();
  private outcome: Ending | null = null;
  private readonly actions: string[] = [];
  private readonly said: string[] = [];
  private readonly notes: string[] = [];
  private seen = 0;
  private timed = 0;
  private planned = false;

  constructor(
    private readonly deps: PlanRunnerDeps,
    private readonly request: PlanRequest,
    private readonly generation: number,
    private readonly current: () => boolean,
    private readonly turn: AbortController,
  ) {}

  /** Dry-run posts nothing and asks nothing. */
  private get dryRun(): boolean {
    return this.request.mode === 'dry-run';
  }

  get finished(): boolean {
    return this.outcome !== null;
  }

  end(outcome: Ending): void {
    if (this.outcome) return;
    this.outcome = outcome;
    this.turn.abort();
  }

  /** End the turn once the commands already received have been handled. */
  endInOrder(outcome: Ending): void {
    this.queue(async () => this.end(outcome));
  }

  accept(lines: readonly StampedLine[]): void {
    for (const { line, marks } of lines) {
      if (this.finished) return;
      if (line.kind === 'rejected') {
        this.deps.onEvent?.({ type: 'rejected', raw: line.raw, reason: line.reason });
        this.endInOrder({ status: 'rejected', note: line.reason });
        return;
      }
      if (++this.seen > MAX_COMMANDS_PER_TURN) {
        this.endInOrder({ status: 'ended', note: `stopped after ${MAX_COMMANDS_PER_TURN} commands` });
        return;
      }
      const command = line;
      const refusal = modeRefusal(this.request.mode, command.verb);
      // Start the risk check now; it overlaps the planner and earlier commands.
      const assessed =
        refusal || MESSAGE_VERBS.has(command.verb)
          ? null
          : this.deps.gate.assess(command, { ...this.deps.assessContext?.(command, this.request), signal: this.turn.signal });
      assessed?.catch(() => undefined); // awaited in order below; avoid an unhandled rejection meanwhile
      this.queue(() => this.handle(command, refusal, assessed, { ...marks, frameAt: this.deps.frameAt?.(this.request) }));
    }
  }

  async settle(): Promise<PlanOutcome> {
    await this.chain;
    const outcome = this.outcome ?? { status: 'ended' as const, note: '' };
    return { ...outcome, ran: this.actions.length, actions: [...this.actions], said: [...this.said], notes: [...this.notes] };
  }

  private queue(work: () => Promise<void>): void {
    this.chain = this.chain.then(async () => {
      if (this.finished || !this.current()) return;
      await work();
    });
  }

  /** Report what became of a command, and time it. */
  private report(event: Extract<PlanEvent, { type: 'command' }>, marks: ActionMarks): void {
    this.deps.onEvent?.(event);
    const { clock, onTiming } = this.deps;
    if (!clock || !onTiming) return;
    const posted = event.outcome === 'dispatched' || event.outcome === 'shown';
    onTiming({
      turn: this.request.turn ?? 1,
      index: this.timed++,
      verb: event.command.verb,
      outcome: event.outcome,
      marks: posted ? { ...marks, dispatchedAt: clock.now() } : marks,
    });
  }

  private async handle(command: PilotCommand, refusal: string | null, assessed: Promise<SafetyVerdict> | null, marks: ActionMarks): Promise<void> {
    const { session, onEvent } = this.deps;
    const report = (event: Omit<Extract<PlanEvent, { type: 'command' }>, 'type' | 'command'>) => this.report({ type: 'command', command, ...event }, marks);
    if (!this.planned) {
      this.planned = true;
      session.dispatch({ type: 'planned', generation: this.generation });
    }
    if (refusal) {
      report({ outcome: 'refused', error: refusal });
      return this.end({ status: 'denied', note: refusal });
    }
    if (MESSAGE_VERBS.has(command.verb)) {
      onEvent?.({ type: 'message', command });
      if (command.verb === 'say') this.said.push(command.args.text);
      if (command.verb === 'note') this.notes.push(command.args.text);
      if (command.verb === 'done') this.end({ status: 'done', note: 'text' in command.args ? command.args.text : '' });
      return;
    }

    let verdict: SafetyVerdict;
    try {
      const confirm = this.dryRun ? undefined : this.confirmPort();
      verdict = await this.deps.gate.finalize(command, await (assessed as Promise<SafetyVerdict>), confirm);
    } catch (error) {
      if (!this.current()) return;
      report({ outcome: 'failed', error: errorName(error) });
      return this.end({ status: 'failed', note: `safety check failed: ${errorName(error)}` });
    }
    if (!this.current()) return;
    const dryRun = this.dryRun;
    // A dry run shows what would ask; it never asks, because nothing will run.
    if (verdict.action === 'deny' || (verdict.action === 'confirm' && !dryRun)) {
      report({ outcome: 'denied', verdict });
      return this.end({ status: 'denied', note: verdict.reason });
    }
    if (dryRun) {
      this.actions.push(command.raw);
      report({ outcome: 'shown', verdict });
      return;
    }
    let result: ExecuteResult;
    try {
      result = await this.deps.executor.execute(command, this.turn.signal);
    } catch (error) {
      result = { ok: false, error: errorName(error) };
    }
    if (!this.current()) {
      report({ outcome: 'stopped', verdict });
      return;
    }
    if (!result.ok && result.denied) {
      report({ outcome: 'refused', verdict, error: result.error });
      return this.end({ status: 'denied', note: result.error ?? 'refused' });
    }
    if (!result.ok) {
      report({ outcome: 'failed', verdict, error: result.error });
      return this.end({ status: 'failed', note: result.error ?? 'the command failed', failedLine: command.raw });
    }
    this.actions.push(command.raw);
    session.dispatch({ type: 'step', generation: this.generation });
    report({ outcome: modePostsInput(this.request.mode) ? 'dispatched' : 'shown', verdict });
  }

  /** The host's confirm port, with the session showing that it waits for the user. */
  private confirmPort(): ConfirmPort | undefined {
    const ask = this.deps.confirm;
    if (!ask) return undefined;
    return async (command, verdict) => {
      if (this.deps.session.dispatch({ type: 'confirm', generation: this.generation })) return false;
      try {
        return await ask(command, verdict);
      } finally {
        this.deps.session.dispatch({ type: 'answered', generation: this.generation });
      }
    };
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'Error';
}

/** A parsed line with the moments it was written, for the action clocks. */
interface StampedLine {
  line: ParsedLine;
  marks: ActionMarks;
}

/**
 * When each line began and ended in the planner's stream. A line begins with
 * the chunk that brought its first character (chunks are the finest time a
 * stream gives) and ends with the chunk that completed it.
 */
class LineStamps {
  private requestAt?: number;
  private lineStartAt?: number;

  constructor(private readonly clock: SessionClock | undefined) {}

  requested(): void {
    this.requestAt = this.clock?.now();
  }

  received(text: string, lines: readonly ParsedLine[]): StampedLine[] {
    const now = this.clock?.now();
    if (this.lineStartAt === undefined && text) this.lineStartAt = now;
    // Only the first line completed by this chunk can have begun earlier; the others began in it.
    const stamped = lines.map((line, i) => ({ line, marks: { requestAt: this.requestAt, lineStartAt: i === 0 ? this.lineStartAt ?? now : now, lineDoneAt: now } }));
    // Text after the last newline starts the next line now; a chunk ending at a newline leaves it to the next chunk.
    if (lines.length > 0) this.lineStartAt = text && !text.endsWith('\n') ? now : undefined;
    return stamped;
  }
}
