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
import type { DesktopControlBridge, DesktopPlatform } from '../../../types/desktopControl.js';
import { plainLine } from '../../../utils/text/plainLine.js';
import type { Decider } from '../decide/decider.js';
import { deciderRiskScorer, deciderStepDone } from '../decide/deciderPorts.js';
import { localDecider } from '../decide/localDecider.js';
import type { PilotCommand } from '../grammar/types.js';
import { isPilotMode, type PilotMode } from '../modes.js';
import { ModelPlanner, type PlannerModel } from '../planner/modelPlanner.js';
import { PlanRunner, type PlanEvent } from '../planner/planRunner.js';
import { TaskRunner, type TaskLimits, type TaskResult } from '../planner/taskRunner.js';
import { PILOT_NAME, pilotOwnerId } from '../product.js';
import { ConfirmationBroker, type ConfirmationEnd, type CurrentState } from '../safety/confirmations.js';
import type { TextRules } from '../safety/keyRules.js';
import { SafetyGate } from '../safety/safetyGate.js';
import { textRules as defaultTextRules } from '../safety/text/textRules.js';
import { MAX_REQUEST_CHARS, PilotSessionMachine, createPilotSession, type PilotPhase } from '../session/pilotSession.js';
import { PilotAppAccess } from './appAccess.js';
import { DesktopExecutor, type OpenPort, type OverlayPort } from './desktopExecutor.js';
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
  | { type: 'confirm'; id: string; summary: string; reason: string; expiresAt: number }
  | { type: 'confirm-ended'; id: string; how: ConfirmationEnd }
  | { type: 'finished'; id: string; result: TaskResult };

export interface PilotStartRequest {
  task: string;
  mode: PilotMode;
  /** The app to work in; the whole screen when absent. */
  app?: string | null;
  /** The user's consent to drive the real pointer in `app` (Drive mode only). */
  driveConsent?: boolean;
}

export type PilotStartResult = { started: true; id: string } | { started: false; reason: string };

export interface PilotControllerDeps {
  bridge: Pick<DesktopControlBridge, 'act' | 'accessibility' | 'observe' | 'stop' | 'resolveTargetApp'>;
  platform: DesktopPlatform;
  /** The planner model for a new run, resolved when it starts; null when none is set up. */
  planner: () => PlannerModel | null;
  /** Risk and done checks; the offline word check when absent. */
  decider?: Decider;
  textRules?: TextRules;
  /** The user's "allow any app" Desktop Control setting, read at every check so a change applies at once. */
  allowAnyApp?: () => boolean;
  /** The app policy; the desktop tools' own one when absent. */
  evaluateApp?: (target: AppTargetDescriptor) => AppAccessDecision;
  overlay?: OverlayPort;
  open?: OpenPort;
  emit(event: PilotHostEvent): void;
  newId(): string;
  limits?: Partial<TaskLimits>;
  /** Timers and clock for confirmations; real ones when absent. */
  now?: () => number;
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
  /** Settles when the run has ended and released the desktop. */
  done?: Promise<TaskResult>;
}

const MAX_APP_CHARS = 200;

export class PilotController {
  private run: Run | null = null;
  private readonly broker: ConfirmationBroker;

  constructor(private readonly deps: PilotControllerDeps) {
    this.broker = new ConfirmationBroker({
      now: deps.now ?? Date.now,
      newId: deps.newId,
      setTimer: deps.setTimer ?? ((run, ms) => setTimeout(run, ms)),
      clearTimer: deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)),
      notify: (event) =>
        'pending' in event
          ? deps.emit({ type: 'confirm', id: event.pending.id, summary: event.pending.summary, reason: event.pending.reason, expiresAt: event.pending.expiresAt })
          : deps.emit({ type: 'confirm-ended', id: event.ended, how: event.how }),
    });
  }

  /** The current run, or null. */
  view(): PilotView | null {
    return this.run ? viewOf(this.run) : null;
  }

  /** Start a run. Refused while one runs, for a bad request, or (in Drive) without consent. */
  start(request: PilotStartRequest): PilotStartResult {
    if (this.run) return { started: false, reason: `${PILOT_NAME} is already working; stop it first` };
    const problem = requestProblem(request);
    if (problem) return { started: false, reason: problem };
    const app = request.app?.trim() || null;
    if (app) {
      const decision = this.evaluateApp({ appName: app });
      if (decision.status === 'blocked') return { started: false, reason: decision.reason };
    }
    const model = this.deps.planner();
    if (!model) return { started: false, reason: `${PILOT_NAME} needs a chat model; open a chat first` };
    if (!model.vision) return { started: false, reason: `${model.name} cannot see the screen; choose a model that can` };
    const id = this.deps.newId();
    const owner = pilotOwnerId(id);
    const session = new PilotSessionMachine(createPilotSession(owner, request.mode, app));
    if (request.mode === 'drive' && request.driveConsent === true) session.dispatch({ type: 'consent', app, given: true });
    const abort = new AbortController();
    const run: Run = { id, owner, session, abort, model };
    session.subscribe(() => this.deps.emit({ type: 'state', view: viewOf(run) }));
    this.run = run;
    run.done = this.execute(run, request.task, app);
    return { started: true, id };
  }

  /** Stop the run: nothing more is posted, open questions end as no, the desktop is released. */
  async stop(): Promise<void> {
    const run = this.run;
    if (!run) return;
    run.abort.abort(new Error('stopped'));
    run.session.dispatch({ type: 'stop' });
    this.broker.cancel(run.owner);
    await this.deps.bridge.stop(run.owner).catch(() => undefined);
    await run.done?.catch(() => undefined);
  }

  /** The user's answer to a confirmation; counts only for the open question of the current run. */
  answer(id: string, approved: boolean): 'accepted' | 'stale' | 'unknown' {
    const run = this.run;
    if (!run) return 'unknown';
    return this.broker.answer(id, approved === true, this.current(run));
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
    this.deps.emit({ type: 'finished', id: run.id, result });
    return result;
  }

  /** The pieces of one run, wired to each other and to the host's ports. */
  private assemble(run: Run, app: string | null): { tasks: TaskRunner; screen: PilotScreen } {
    const { deps } = this;
    const decider = deps.decider ?? localDecider;
    const screen = new PilotScreen();
    const target = app ? { appName: app } : undefined;
    const mode = run.session.state.mode;
    const planner = new ModelPlanner({ model: run.model, platform: deps.platform, view: pilotFrameView, held: () => screen.held, draw: Boolean(deps.overlay) });
    const runner = new PlanRunner({
      planner,
      executor: new DesktopExecutor({
        bridge: deps.bridge,
        owner: run.owner,
        screen,
        focusMode: mode === 'drive' ? 'foreground' : 'background',
        target,
        access: new PilotAppAccess({
          bridge: deps.bridge,
          owner: run.owner,
          evaluate: (t) => this.evaluateApp(t),
          approve: (app, reason) => this.approveApp(run, app, reason),
        }),
        overlay: deps.overlay,
        open: deps.open,
      }),
      gate: new SafetyGate({
        platform: deps.platform,
        textRules: deps.textRules ?? defaultTextRules,
        scorer: decider === localDecider ? null : deciderRiskScorer(decider),
      }),
      session: run.session,
      confirm: this.broker.portFor(() => this.current(run)),
      parser: (request) => planner.parserOptions(request),
      assessContext: (_command: PilotCommand, request) => ({ frame: request.frame, context: `Task: ${request.task}` }),
      onEvent: (event) => this.report(event),
    });
    const tasks = new TaskRunner({
      session: run.session,
      planner: runner,
      observer: new DesktopObserver({ bridge: deps.bridge, owner: run.owner, screen, target }),
      verifier: decider.textOnly ? undefined : deciderStepDone(decider),
      limits: deps.limits,
    });
    return { tasks, screen };
  }

  private report(event: PlanEvent): void {
    if (event.type === 'rejected') return this.deps.emit({ type: 'line', line: event.raw, outcome: 'rejected', reason: event.reason });
    if (event.type === 'message') {
      if (event.command.verb === 'say') this.deps.emit({ type: 'said', text: event.command.args.text });
      return;
    }
    this.deps.emit({ type: 'line', line: event.command.raw, outcome: event.outcome, reason: event.error || event.verdict?.reason || undefined });
  }
}

function viewOf(run: Run): PilotView {
  const s = run.session.state;
  return { id: run.id, phase: s.phase, mode: s.mode, app: s.targetApp, task: s.task?.text ?? '', steps: s.steps, note: s.note };
}

/** Why a start request cannot run, or null. Everything in it comes from a window: check it all. */
export function requestProblem(request: PilotStartRequest): string | null {
  if (typeof request !== 'object' || request === null) return 'invalid request';
  if (typeof request.task !== 'string' || !request.task.trim()) return `say what ${PILOT_NAME} should do`;
  if (request.task.length > MAX_REQUEST_CHARS) return `the task is longer than ${MAX_REQUEST_CHARS} characters`;
  if (!isPilotMode(request.mode)) return 'unknown mode';
  if (request.app !== undefined && request.app !== null && (typeof request.app !== 'string' || request.app.length > MAX_APP_CHARS)) return 'invalid app';
  if (request.driveConsent !== undefined && typeof request.driveConsent !== 'boolean') return 'invalid consent';
  if (request.mode === 'drive' && request.driveConsent !== true) return 'Drive mode moves your pointer: allow it first';
  return null;
}
