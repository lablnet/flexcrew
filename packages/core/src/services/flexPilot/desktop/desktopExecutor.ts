/**
 * Flex Pilot's executor on the desktop-control bridge: each command becomes
 * the step `desktopStepFor` decides and is posted through the same
 * `DesktopControlBridge` the desktop tools use, so the desktop lease, Stop,
 * pause, takeover, the secure-field check and the screenshot ownership rules
 * all apply unchanged. Nothing here talks to the OS directly.
 */

import type { DesktopCaptureResult, DesktopControlBridge, DesktopFocusMode } from '../../../types/desktopControl.js';
import type { PilotCommand, Rect } from '../grammar/types.js';
import type { ExecuteResult, ExecutorPort } from '../planner/planRunner.js';
import { desktopStepFor, type ActStep } from './desktopSteps.js';
import type { PilotAppAccess } from './appAccess.js';
import type { PilotScreen } from './pilotScreen.js';

/** Shows a drawing, a point or an answer on the overlay. */
export type OverlayPort = (command: PilotCommand, signal: AbortSignal) => Promise<ExecuteResult>;
/** Opens an app, folder or link the grammar already checked. */
export type OpenPort = (target: string, signal: AbortSignal) => Promise<ExecuteResult>;

/** Puts a part of the latest screenshot on the clipboard as a picture. */
export type CopyPort = (capture: DesktopCaptureResult, region: Rect, signal: AbortSignal) => Promise<ExecuteResult>;

export interface DesktopExecutorDeps {
  /** A pause after each action that reached the OS (the run's pace); none when absent. */
  pauseAfterMs?: number;
  bridge: Pick<DesktopControlBridge, 'act' | 'accessibility'>;
  /** The session acting: the lease and the screenshots belong to it. */
  owner: string;
  screen: PilotScreen;
  /** Background acts without the user's focus; drive uses the real pointer. */
  focusMode: Exclude<DesktopFocusMode, 'auto'>;
  /** The app the session works in, when it has one; read at every step (a Background task can adopt the app it opens). */
  target?: { appName?: string; pid?: number; windowId?: string };
  /** The app policy, checked before every input; without it nothing is checked (tests only). */
  access?: PilotAppAccess;
  overlay?: OverlayPort;
  open?: OpenPort;
  copy?: CopyPort;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const ok: ExecuteResult = { ok: true };
const fail = (error: string): ExecuteResult => ({ ok: false, error });
/** Refused by the app policy or the user: the task ends rather than trying another way. */
const deny = (error: string): ExecuteResult => ({ ok: false, error, denied: true });

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason ?? new Error('aborted'));
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class DesktopExecutor implements ExecutorPort {
  private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;

  constructor(private readonly deps: DesktopExecutorDeps) {
    this.sleep = deps.sleep ?? abortableSleep;
  }

  /** After an action that reached the OS, wait the run's pause before the next one. */
  private async paced(result: ExecuteResult, signal: AbortSignal): Promise<ExecuteResult> {
    const pause = this.deps.pauseAfterMs ?? 0;
    if (result.ok && pause > 0) await this.sleep(pause, signal);
    return result;
  }

  async execute(command: PilotCommand, signal: AbortSignal): Promise<ExecuteResult> {
    const { screen } = this.deps;
    const step = desktopStepFor(command, screen.stepContext());
    try {
      switch (step.kind) {
        case 'refused':
          return fail(step.reason);
        case 'act':
          return await this.paced(await this.act(step.request, signal), signal);
        case 'ax':
          // A line written for an earlier look names an element that may have moved or gone.
          if (step.table !== undefined && step.table !== screen.latest?.screenshot_id) return fail('that element table is out of date; look again');
          return await this.paced(await this.accessibility(step.refId, step.action, step.typeAfter, signal), signal);
        case 'sleep':
          await this.sleep(step.ms, signal);
          return ok;
        case 'inspect':
          screen.requestZoom(step.region);
          return ok;
        case 'hold_key':
          screen.hold(step.key);
          return ok;
        case 'release_key':
          return screen.release(step.key) ? ok : fail(`${step.key} is not held`);
        case 'hold_mouse':
          if (!screen.stepContext().pointer) return fail('move the pointer before holding the mouse button');
          screen.setMouseHeld(true);
          return ok;
        case 'release_mouse':
          screen.setMouseHeld(false);
          return ok;
        case 'open':
          return this.deps.open ? await this.deps.open(step.target, signal) : fail('opening apps and links is not available here');
        case 'copy': {
          const capture = screen.latest;
          if (!capture) return fail('no screenshot to copy from yet');
          if (!this.deps.copy) return fail('copying part of the screen is not available here');
          // The picture is of the app the run works in, so the app policy applies as for any action.
          const refused = await this.deps.access?.refusal({ screenshotId: capture.screenshot_id, target: this.deps.target }, signal);
          if (refused) return deny(refused);
          return await this.deps.copy(capture, step.region, signal);
        }
        case 'show':
          return this.deps.overlay ? await this.deps.overlay(step.command, signal) : fail('this session cannot draw on the screen');
      }
    } catch (error) {
      return fail(message(error));
    }
  }

  private async act(request: ActStep, signal: AbortSignal): Promise<ExecuteResult> {
    const { bridge, owner, screen, target, focusMode } = this.deps;
    const capture = screen.latest;
    const pointer = request.x !== undefined && request.y !== undefined;
    if (pointer && !capture) return fail('no screenshot to aim at yet');
    const refused = await this.deps.access?.refusal({ screenshotId: capture?.screenshot_id, target }, signal);
    if (refused) return deny(refused);
    const result = await bridge.act(
      owner,
      { ...request, screenshot_id: capture?.screenshot_id, focusMode, pid: target?.pid, windowId: target?.windowId, appName: target?.appName },
      signal,
    );
    if (!result.ok) return fail(result.message);
    const end = request.end_x !== undefined && request.end_y !== undefined ? { x: request.end_x, y: request.end_y } : pointer ? { x: request.x!, y: request.y! } : null;
    if (end) screen.pointerMoved(end.x, end.y);
    return ok;
  }

  private async accessibility(refId: string, action: 'press' | 'focus', typeAfter: string | undefined, signal: AbortSignal): Promise<ExecuteResult> {
    const { bridge, owner, target, screen } = this.deps;
    const refused = await this.deps.access?.refusal({ screenshotId: screen.latest?.screenshot_id, target }, signal);
    if (refused) return deny(refused);
    const result = await bridge.accessibility(owner, { action: 'ax_action', refId, axAction: action, pid: target?.pid, windowId: target?.windowId }, signal);
    if ('ok' in result && !result.ok) return fail(result.message);
    if (typeAfter === undefined) return ok;
    return this.act({ action: 'type_text', text: typeAfter }, signal);
  }
}
