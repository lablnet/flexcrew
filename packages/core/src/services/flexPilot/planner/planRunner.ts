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
import type { ActionOutcome } from '../timing/actionClocks.js';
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
}

type Ending = Pick<PlanOutcome, 'status' | 'note'>;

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
          if (text) state.accept(parser.feed(text));
        }
        if (current() && !state.finished) state.accept(parser.flush());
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

  accept(lines: ParsedLine[]): void {
    for (const line of lines) {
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
      this.queue(() => this.handle(command, refusal, assessed));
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

  private async handle(command: PilotCommand, refusal: string | null, assessed: Promise<SafetyVerdict> | null): Promise<void> {
    const { session, onEvent } = this.deps;
    if (!this.planned) {
      this.planned = true;
      session.dispatch({ type: 'planned', generation: this.generation });
    }
    if (refusal) {
      onEvent?.({ type: 'command', command, outcome: 'refused', error: refusal });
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
      onEvent?.({ type: 'command', command, outcome: 'failed', error: errorName(error) });
      return this.end({ status: 'failed', note: `safety check failed: ${errorName(error)}` });
    }
    if (!this.current()) return;
    const dryRun = this.dryRun;
    // A dry run shows what would ask; it never asks, because nothing will run.
    if (verdict.action === 'deny' || (verdict.action === 'confirm' && !dryRun)) {
      onEvent?.({ type: 'command', command, outcome: 'denied', verdict });
      return this.end({ status: 'denied', note: verdict.reason });
    }
    if (dryRun) {
      this.actions.push(command.raw);
      onEvent?.({ type: 'command', command, outcome: 'shown', verdict });
      return;
    }
    let result: ExecuteResult;
    try {
      result = await this.deps.executor.execute(command, this.turn.signal);
    } catch (error) {
      result = { ok: false, error: errorName(error) };
    }
    if (!this.current()) {
      onEvent?.({ type: 'command', command, outcome: 'stopped', verdict });
      return;
    }
    if (!result.ok && result.denied) {
      onEvent?.({ type: 'command', command, outcome: 'refused', verdict, error: result.error });
      return this.end({ status: 'denied', note: result.error ?? 'refused' });
    }
    if (!result.ok) {
      onEvent?.({ type: 'command', command, outcome: 'failed', verdict, error: result.error });
      return this.end({ status: 'failed', note: result.error ?? 'the command failed' });
    }
    this.actions.push(command.raw);
    session.dispatch({ type: 'step', generation: this.generation });
    onEvent?.({ type: 'command', command, outcome: modePostsInput(this.request.mode) ? 'dispatched' : 'shown', verdict });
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
