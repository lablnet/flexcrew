/**
 * One Flex Pilot run on this computer, assembled from the core pieces: the
 * session machine, the safety gate, the confirmation broker, the desktop
 * executor and observer, the model planner and the task runner. A host
 * supplies the desktop-control bridge, the models and a way to show events;
 * it starts, stops and answers through this class only.
 *
 * One run at a time: the desktop lease is device-wide anyway, and a second
 * pilot would only be refused by it later.
 */

import { evaluateDesktopAppAccess, type AppAccessDecision, type AppTargetDescriptor } from '../../desktopControl/appPolicy.js';
import type { DesktopCaptureResult, DesktopControlBridge, DesktopControlState, DesktopPlatform } from '../../../types/desktopControl.js';
import type { LumaGrid } from '../../desktopControl/frameChange.js';
import { plainLine } from '../../../utils/text/plainLine.js';
import type { Decider } from '../decide/decider.js';
import { deciderRiskScorer, deciderStepDone } from '../decide/deciderPorts.js';
import { localDecider } from '../decide/localDecider.js';
import { StructuredDecider, type DecisionModel } from '../decide/structuredDecider.js';
import type { PilotCommand } from '../grammar/types.js';
import type { PilotMode } from '../modes.js';
import { InstantPlanner } from '../planner/instantPlanner.js';
import { RoutinePlanner } from '../planner/routinePlanner.js';
import { RoutineRecording, parseRoutinePlan, type PilotRoutinePlan } from '../routines/pilotRoutines.js';
import { ModelPlanner, type PlannerModel } from '../planner/modelPlanner.js';
import { PlanRunner, type PlanEvent, type ExecuteResult } from '../planner/planRunner.js';
import { TaskRunner, type StepDonePort, type TaskLimits, type TaskResult } from '../planner/taskRunner.js';
import { PilotSteering } from '../planner/steering.js';
import type { PilotGuidance } from '../notes/pilotNotes.js';
import { DEFAULT_PILOT_PACE, pacePauseMs, type PilotPace } from '../pacing.js';
import { createSessionClock, TimingLog, type DerivedClock } from '../timing/actionClocks.js';
import type { LatencySummary } from '../../../utils/stats/latency.js';
import { PILOT_NAME, pilotOwnerId } from '../product.js';
import { ConfirmationBroker, countdownMs, type AnswerResult, type ConfirmationEnd, type CurrentState } from '../safety/confirmations.js';
import type { TextRules } from '../safety/keyRules.js';
import { SafetyGate } from '../safety/safetyGate.js';
import { flaggedStep, type FlaggedStep } from '../safety/flaggedSteps.js';
import { textRules as defaultTextRules } from '../safety/text/textRules.js';
import { PilotSessionMachine, createPilotSession, type PilotPhase } from '../session/pilotSession.js';
import { startRequestProblem, type PilotStartRequest } from '../session/startRequest.js';
import type { LastScroll } from '../instant/instantCommands.js';
import { pilotInterruptReason } from './desktopInterrupts.js';
import { OverlayScene, type OverlayShape, type ScreenPoint } from './overlayScene.js';
import { appOpenedBy, copyCapture, openTarget, type ClipboardHost, type OpenHost } from './openTargets.js';
import { PilotAppAccess } from './appAccess.js';
import { AppBinding } from './appBinding.js';
import { DesktopExecutor } from './desktopExecutor.js';
import { DesktopObserver } from './desktopObserver.js';
import { PilotScreen, pilotFrameView } from './pilotScreen.js';

/** What the user sees of a run. Task and note are the user's and the run's own text. */
export interface PilotView {
  id: string;
  phase: PilotPhase;
  mode: PilotMode;
  app: string | null;
  task: string;
  steps: number;
  note: string;
}

export type PilotHostEvent =
  | { type: 'state'; view: PilotView }
  | { type: 'line'; line: string; outcome: string; reason?: string }
  | { type: 'said'; text: string }
  /** A task the planner suggested (`task add "..."`): the model's words, listed for the user to start or not. */
  | { type: 'task-suggested'; text: string }
  /** A written answer Flex Pilot showed (`answer "..."`): the model's words, for the user to read or copy. */
  | { type: 'answer'; text: string }
  | {
      type: 'confirm';
      id: string;
      summary: string;
      reason: string;
      /** When it ends as a no (wall clock, ms). Sent again with the same id when it is held or let go. */
      expiresAt: number;
      /** The countdown's full length, for a risky action; absent for a question with the plain limit. */
      countdownMs?: number;
      /** Held by the user: the countdown stands still, with `remainingMs` left. */
      held?: boolean;
      remainingMs?: number;
    }
  | { type: 'confirm-ended'; id: string; how: ConfirmationEnd }
  | {
      type: 'finished';
      id: string;
      result: TaskResult;
      timing: RunTiming;
      /** The finished task as a routine the user may save; only for a task that was not itself a routine. */
      routine?: PilotRoutinePlan;
    };

/** How long a run's actions took, per clock (content-free). */
export type RunTiming = Record<DerivedClock, LatencySummary>;

/** Most action timings one run keeps. */
const RUN_TIMING_LIMIT = 500;

export type { PilotStartRequest };

export type PilotStartResult = { started: true; id: string } | { started: false; reason: string };

/** The host's see-through window: it shows the scene it is given, and clears it. */
export interface OverlayHost {
  show(shapes: readonly OverlayShape[]): void;
  /** Where the user's mouse is now, in screen points; an `answer` with no place is shown there. */
  pointer?(): ScreenPoint | null;
  /** Clear after `afterMs` (0 = now); a `show` before then keeps the new scene. */
  clear(afterMs: number): void;
}

/** How long a finished run's drawings stay on screen. */
export const OVERLAY_LINGER_MS = 10_000;

export interface PilotControllerDeps {
  /** The pauses between looks while waiting for a window or a change; tests pass their own. */
  observerWait?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** A screenshot's brightness grid, so a look after input can tell when the screen really changed. */
  frameSignature?: (capture: DesktopCaptureResult) => LumaGrid | null;
  bridge: Pick<DesktopControlBridge, 'act' | 'accessibility' | 'observe' | 'stop' | 'resolveTargetApp'>;
  platform: DesktopPlatform;
  /** The planner model for a new run, resolved when it starts; null when none is set up. */
  planner: () => PlannerModel | null;
  /**
   * The model that looks at the screen when a run says it is done, resolved with the planner;
   * without one that can see, a finished task is taken as the planner said.
   */
  checker?: () => DecisionModel | null;
  /** Risk and done checks; the offline word check when absent. */
  decider?: Decider;
  textRules?: TextRules;
  /** The user's "allow any app" Desktop Control setting, read at every check so a change applies at once. */
  allowAnyApp?: () => boolean;
  /** The app policy; the desktop tools' own one when absent. */
  evaluateApp?: (target: AppTargetDescriptor) => AppAccessDecision;
  /** The see-through window drawings and Guide's pointers are shown in; without it nothing is drawn. */
  overlay?: OverlayHost;
  /** The OS calls behind `open` and `copy`; without them those lines fail with a reason. */
  opener?: OpenHost;
  clipboard?: ClipboardHost;
  /** The user's standing instructions and notes for the run's app, read when a run starts. */
  guidance?: (app: string | null) => PilotGuidance;
  /** A step the safety rules flagged (asked about or refused), for the local flagged-step record. */
  flagged?: (step: FlaggedStep) => void;
  emit(event: PilotHostEvent): void;
  newId(): string;
  limits?: Partial<TaskLimits>;
  /** Seconds a question about a risky action counts down before it ends as a no; read at each question. */
  countdownSeconds?: () => number;
  /** How soon after a question appears a yes counts; `CONFIRMATION_SETTLE_MS` when absent. */
  confirmSettleMs?: number;
  /** Timers and clock for confirmations; real ones when absent. */
  now?: () => number;
  /** Monotonic milliseconds for the action clocks; `performance.now` when absent. */
  monotonicMs?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

interface Run {
  id: string;
  owner: string;
  session: PilotSessionMachine;
  abort: AbortController;
  /** The planner model chosen when the run started. */
  model: PlannerModel;
  /** The check of a claimed "done", chosen with the planner; none when no model that can see was given. */
  checker?: StepDonePort;
  /** Content-free timings of this run's actions. */
  timings: TimingLog;
  /** Settles when the run has ended and released the desktop. */
  done?: Promise<TaskResult>;
  /** Why it was stopped, when something other than the user's Stop ended it. */
  stopReason?: string;
  /** Words the user adds while it works. */
  steering: PilotSteering;
  /** The saved routine this run replays, checked again when it started. */
  routine?: PilotRoutinePlan;
  /** The steps this run dispatched, offered as a routine when it finishes. */
  recording?: RoutineRecording;
  pace: PilotPace;
}

export class PilotController {
  private run: Run | null = null;
  private readonly broker: ConfirmationBroker;
  private readonly now: () => number;
  /** The last scroll that ran, in any task; "again" in the next one repeats it. */
  private lastScroll: LastScroll | null = null;

  constructor(private readonly deps: PilotControllerDeps) {
    this.now = deps.now ?? Date.now;
    this.broker = new ConfirmationBroker({
      now: this.now,
      newId: deps.newId,
      settleMs: deps.confirmSettleMs,
      setTimer: deps.setTimer ?? ((run, ms) => setTimeout(run, ms)),
      clearTimer: deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)),
      notify: (event) => {
        if (!('pending' in event)) return deps.emit({ type: 'confirm-ended', id: event.ended, how: event.how });
        const { id, summary, reason, expiresAt, countdownMs: total, held, remainingMs } = event.pending;
        deps.emit({
          type: 'confirm',
          id,
          summary,
          reason,
          expiresAt,
          ...(total !== undefined ? { countdownMs: total } : {}),
          ...(held !== undefined ? { held } : {}),
          ...(remainingMs !== undefined ? { remainingMs } : {}),
        });
      },
    });
  }

  /** The current run, or null. */
  view(): PilotView | null {
    return this.run ? viewOf(this.run) : null;
  }

  /** Start a run. Refused while one runs, for a bad request, or (in Drive) without consent. */
  start(request: PilotStartRequest & { routine?: PilotRoutinePlan }): PilotStartResult {
    if (this.run) return { started: false, reason: `${PILOT_NAME} is already working; stop it first` };
    const problem = startRequestProblem(request);
    if (problem) return { started: false, reason: problem };
    // A routine is the host's own (never the window's), and it is checked again here all the same.
    const routine = request.routine === undefined ? undefined : parseRoutinePlan(request.routine);
    if (routine === null || (routine && (routine.request !== request.task || routine.app !== (request.app?.trim() || null)))) {
      return { started: false, reason: 'that routine cannot run' };
    }
    const app = request.app?.trim() || null;
    if (app) {
      const decision = this.evaluateApp({ appName: app });
      if (decision.status === 'blocked') return { started: false, reason: decision.reason };
    }
    const model = this.deps.planner();
    if (!model) return { started: false, reason: `${PILOT_NAME} needs a model; set one up in Settings` };
    if (!model.vision) return { started: false, reason: `${model.name} cannot see the screen; choose one that can in Settings › Flex Pilot` };
    const id = this.deps.newId();
    const owner = pilotOwnerId(id);
    const session = new PilotSessionMachine(createPilotSession(owner, request.mode, app));
    if (request.mode === 'drive' && request.driveConsent === true) session.dispatch({ type: 'consent', app, given: true });
    const abort = new AbortController();
    const checking = this.deps.checker?.();
    const checker = checking?.vision ? deciderStepDone(new StructuredDecider(checking)) : undefined;
    const run: Run = {
      id, owner, session, abort, model, checker,
      timings: new TimingLog(RUN_TIMING_LIMIT),
      steering: new PilotSteering(),
      pace: request.pace ?? DEFAULT_PILOT_PACE,
      ...(routine ? { routine } : { recording: new RoutineRecording(request.task, app, request.mode) }),
    };
    session.subscribe(() => this.deps.emit({ type: 'state', view: viewOf(run) }));
    this.run = run;
    run.done = this.execute(run, request.task, app);
    return { started: true, id };
  }

  /** How run `id` ends, once it has; null when `id` is not the run going on now. */
  finished(id: string): Promise<TaskResult> | null {
    return this.run?.id === id ? this.run.done ?? null : null;
  }

  /**
   * Stop the run: nothing more is posted, open questions end as no, the desktop is released.
   * `reason` becomes the run's summary when given.
   */
  async stop(reason?: string): Promise<void> {
    const run = this.run;
    if (!run) return;
    if (reason && !run.stopReason) run.stopReason = reason;
    run.abort.abort(new Error('stopped'));
    run.session.dispatch({ type: 'stop' });
    this.broker.cancel(run.owner);
    await this.deps.bridge.stop(run.owner).catch(() => undefined);
    await run.done?.catch(() => undefined);
  }

  /**
   * Add the user's words to run `id` while it works: the current turn is cut short (nothing more
   * of the old plan is posted, an open question ends as no) and the next turn plans again.
   */
  steer(id: string, text: unknown): { ok: true } | { ok: false; reason: string } {
    const run = this.run;
    if (!run || run.id !== id || !isWorking(run.session.state.phase)) return { ok: false, reason: `${PILOT_NAME} is not working on that task` };
    const problem = run.steering.add(text);
    if (problem) return { ok: false, reason: problem };
    this.broker.cancel(run.owner);
    return { ok: true };
  }

  /** The user's answer to a confirmation; counts only for the open question of the current run. */
  answer(id: string, approved: boolean): AnswerResult {
    const run = this.run;
    if (!run) return 'unknown';
    return this.broker.answer(id, approved === true, this.current(run));
  }

  /** The user is reading question `id` (true) or moved away (false): its countdown stands still meanwhile. */
  hold(id: string, holding: boolean): void {
    const run = this.run;
    if (!run || !this.broker.open(run.owner).some((q) => q.id === id)) return;
    this.broker.hold(id, holding === true);
  }

  /** The desktop service's state changed: a pause of this run's control ends the run. */
  async desktopStateChanged(state: Pick<DesktopControlState, 'paused' | 'pauseReason' | 'sessionName'>): Promise<void> {
    const run = this.run;
    const reason = run ? pilotInterruptReason(state, run.owner) : null;
    if (reason) await this.stop(reason);
  }

  /** Quit: stop the run and end every question. */
  async dispose(): Promise<void> {
    await this.stop();
    this.broker.cancelAll();
  }

  private evaluateApp(target: AppTargetDescriptor): AppAccessDecision {
    return this.deps.evaluateApp ? this.deps.evaluateApp(target) : evaluateDesktopAppAccess(target, { allowAnyApp: this.deps.allowAnyApp?.() === true });
  }

  /** Ask the user to let this run control `app`: a question of its own, never a confirmation of an action. */
  private approveApp(run: Run, app: AppTargetDescriptor, reason: string): Promise<boolean> {
    const current = this.current(run);
    const name = plainLine(app.appName, 80) || 'this app';
    return this.broker.ask(
      { pilotId: run.owner, generation: current.generation, commandIndex: -1, line: `control ${name}`, app: current.app },
      `Let ${PILOT_NAME} control ${name}`,
      reason,
    );
  }

  private current(run: Run): CurrentState {
    return { pilotId: run.owner, generation: run.session.state.generation, app: run.session.state.targetApp };
  }

  private async execute(run: Run, task: string, app: string | null): Promise<TaskResult> {
    let screen: PilotScreen | null = null;
    let result: TaskResult;
    try {
      // Let start() return and the host show the run before the first look.
      await Promise.resolve();
      const assembled = this.assemble(run, app);
      screen = assembled.screen;
      result = await assembled.tasks.run(task, 'user', run.abort.signal);
    } catch (error) {
      result = { status: 'error', summary: error instanceof Error ? error.message : String(error), turns: 0, commands: 0 };
    } finally {
      screen?.reset();
      this.broker.cancel(run.owner);
      await this.deps.bridge.stop(run.owner).catch(() => undefined);
      if (this.run === run) this.run = null;
    }
    if (run.stopReason && result.status === 'stopped') result = { ...result, summary: run.stopReason };
    // Drawings go at once when the run was stopped; otherwise they stay a moment to be read.
    this.deps.overlay?.clear(result.status === 'stopped' ? 0 : OVERLAY_LINGER_MS);
    const candidate = run.recording?.candidate(result.status);
    this.deps.emit({ type: 'finished', id: run.id, result, timing: run.timings.summary(), ...(candidate ? { routine: candidate } : {}) });
    return result;
  }

  /** Show one drawing or pointer line on the overlay, on the screenshot it was written for. */
  private async show(scene: OverlayScene, screen: PilotScreen, command: PilotCommand): Promise<ExecuteResult> {
    const capture = screen.latest;
    if (!capture) return { ok: false, error: 'no screenshot to draw on yet' };
    const shown = scene.apply(command, capture, this.deps.overlay?.pointer?.() ?? null);
    if (!shown.ok) return shown;
    this.deps.overlay?.show(scene.current);
    return { ok: true };
  }

  /**
   * Carry out an `open` line. An app opened in Background stays behind the user's windows, so the
   * steps after it could neither see it nor reach it: a Background task with no app adopts it, as
   * the reference does, and looks at and acts in that app from then on.
   */
  private async open(run: Run, host: OpenHost, raw: string, options: Parameters<typeof openTarget>[2], signal: AbortSignal): Promise<ExecuteResult> {
    const result = await openTarget(host, raw, options, signal);
    const opened = result.ok ? appOpenedBy(raw) : null;
    if (opened && run.session.state.mode === 'background' && run.session.state.targetApp === null) run.session.dispatch({ type: 'adopt', app: opened });
    return result;
  }

  /** The pieces of one run, wired to each other and to the host's ports. */
  private assemble(run: Run, app: string | null): { tasks: TaskRunner; screen: PilotScreen } {
    const { deps } = this;
    const decider = deps.decider ?? localDecider;
    const screen = new PilotScreen();
    // Read when each step runs: a Background task with no app adopts the app it opens,
    // and once the app was seen, every step also names the process it was seen in.
    const binding = new AppBinding();
    const runTarget = () => binding.target(run.session.state.targetApp);
    const mode = run.session.state.mode;
    const model = new ModelPlanner({ model: run.model, platform: deps.platform, view: pilotFrameView, held: () => screen.held, draw: Boolean(deps.overlay), guidance: deps.guidance?.(app) });
    const scene = new OverlayScene();
    deps.overlay?.clear(0);
    const instant = new InstantPlanner({
      fallback: model,
      platform: deps.platform,
      app,
      size: pilotFrameView,
      lastScroll: () => this.lastScroll,
      now: this.now,
    });
    // A saved routine replays its steps first and hands the rest to the planner.
    const planner = run.routine ? new RoutinePlanner({ routine: run.routine, fallback: instant, size: pilotFrameView }) : instant;
    const clock = createSessionClock(deps.monotonicMs);
    // When each frame was seen, so the observation clock can count from it.
    const seenAt = new WeakMap<object, number>();
    // One app policy per run: what it allowed is remembered for the run, for every kind of action.
    const access = new PilotAppAccess({
      bridge: deps.bridge,
      owner: run.owner,
      evaluate: (t) => this.evaluateApp(t),
      approve: (app, reason) => this.approveApp(run, app, reason),
    });
    const observer = new DesktopObserver({
      bridge: deps.bridge,
      owner: run.owner,
      screen,
      get target() {
        return runTarget();
      },
      access,
      seen: (capture) => binding.saw(run.session.state.targetApp, capture.window?.pid),
      signature: deps.frameSignature,
      wait: deps.observerWait,
    });
    const runner = new PlanRunner({
      planner,
      clock,
      frameAt: (request) => (typeof request.frame === 'object' && request.frame !== null ? seenAt.get(request.frame) : undefined),
      onTiming: (timing) => run.timings.record(timing),
      executor: new DesktopExecutor({
        bridge: deps.bridge,
        owner: run.owner,
        screen,
        focusMode: mode === 'drive' ? 'foreground' : 'background',
        pauseAfterMs: pacePauseMs(run.pace),
        get target() {
          return runTarget();
        },
        access,
        overlay: deps.overlay ? (command) => this.show(scene, screen, command) : undefined,
        open: deps.opener ? (raw, signal) => this.open(run, deps.opener!, raw, { access, background: mode !== 'drive' }, signal) : undefined,
        copy: deps.clipboard ? (capture, region, signal) => copyCapture(deps.clipboard!, capture, region, signal) : undefined,
      }),
      gate: new SafetyGate({
        platform: deps.platform,
        textRules: deps.textRules ?? defaultTextRules,
        scorer: decider === localDecider ? null : deciderRiskScorer(decider),
      }),
      session: run.session,
      confirm: this.broker.portFor(() => this.current(run), () => countdownMs(deps.countdownSeconds?.())),
      parser: (request) => planner.parserOptions(request),
      assessContext: (_command: PilotCommand, request) => ({ frame: request.frame, context: `Task: ${request.task}` }),
      onEvent: (event) => this.report(run, event),
    });
    const tasks = new TaskRunner({
      session: run.session,
      planner: runner,
      observer: {
        observe: async (signal) => {
          const look = await observer.observe(signal);
          if (look && typeof look.frame === 'object' && look.frame !== null) seenAt.set(look.frame, clock.now());
          return look;
        },
      },
      verifier: run.checker ?? (decider.textOnly ? undefined : deciderStepDone(decider)),
      limits: deps.limits,
      steering: run.steering,
    });
    return { tasks, screen };
  }

  private report(run: Run, event: PlanEvent): void {
    if (event.type === 'command' && event.outcome === 'dispatched') run.recording?.acknowledge(event.command);
    if (event.type === 'command' && event.verdict?.flagged) {
      this.deps.flagged?.(flaggedStep({
        at: this.now(),
        app: run.session.state.targetApp,
        line: event.command.raw,
        reason: event.verdict.reason,
        asked: event.verdict.asked === true,
        ran: event.outcome === 'dispatched' || (event.outcome === 'shown' && run.session.state.mode === 'guide'),
        dryRun: run.session.state.mode === 'dry-run',
      }));
    }
    if (event.type === 'rejected') return this.deps.emit({ type: 'line', line: event.raw, outcome: 'rejected', reason: event.reason });
    if (event.type === 'message') {
      if (event.command.verb === 'say') this.deps.emit({ type: 'said', text: event.command.args.text });
      if (event.command.verb === 'task' && event.command.args.op === 'add') this.deps.emit({ type: 'task-suggested', text: event.command.args.text });
      return;
    }
    // A scroll that ran is what "again" repeats in the next task.
    if (event.outcome === 'dispatched' && event.command.verb === 'scroll') {
      this.lastScroll = { at: this.now(), dx: event.command.args.dx, dy: event.command.args.dy };
    }
    this.deps.emit({ type: 'line', line: event.command.raw, outcome: event.outcome, reason: event.error || event.verdict?.reason || undefined });
    const { command } = event;
    if (command.verb === 'draw' && command.args.shape === 'answer' && command.args.text && (event.outcome === 'shown' || event.outcome === 'dispatched')) {
      this.deps.emit({ type: 'answer', text: command.args.text });
    }
  }
}

function isWorking(phase: PilotPhase): boolean {
  return phase === 'thinking' || phase === 'working' || phase === 'confirming';
}

function viewOf(run: Run): PilotView {
  const s = run.session.state;
  return { id: run.id, phase: s.phase, mode: s.mode, app: s.targetApp, task: s.task?.text ?? '', steps: s.steps, note: s.note };
}
