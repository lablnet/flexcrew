import type { DesktopActRequest, DesktopActResult, DesktopCaptureResult } from '@flexcrew/core/types/desktopControl.js';
import { pressedPoints, type ScreenPointXY } from '@flexcrew/core/services/desktopControl/clickGuard.js';
import type { CaptureRegistry } from './captureRegistry.js';
import { imagePixelToLogicalPoint } from './coordinates.js';
import type { NativeHelperClient } from './nativeHelperClient.js';

export interface ResolvedTargetApp {
  pid: number;
  appName: string;
  appId: string;
  title?: string;
}

const MOUSE_ACTIONS = new Set([
  'click',
  'double_click',
  'triple_click',
  'right_click',
  'middle_click',
  'mouse_move',
  'mouse_down',
  'mouse_up',
  'mouse_drag',
  'scroll',
]);

async function focusTargetWindowIfNeeded(
  helper: NativeHelperClient,
  pid: number | undefined,
  windowId: string | undefined,
  useBackground: boolean
): Promise<void> {
  if (useBackground || !pid) return;
  await helper.call('focus_app', { pid, windowId }).catch(() => {});
  await new Promise((r) => setTimeout(r, 180));
}

async function executePointerAction(opts: ExecuteDesktopActOptions): Promise<void> {
  const { helper, captures, req, target, useBackground } = opts;
  const capture = await captures.getFreshCaptureOrThrow(req.screenshot_id, helper, opts.owner);
  if (req.x === undefined || req.y === undefined) {
    throw new Error('Mouse action requires x and y coordinates.');
  }
  const start = imagePixelToLogicalPoint(
    req.x,
    req.y,
    capture.imageWidth,
    capture.imageHeight,
    capture.logicalBounds
  );
  const end =
    req.action === 'mouse_drag'
      ? imagePixelToLogicalPoint(
          req.end_x ?? req.x,
          req.end_y ?? req.y,
          capture.imageWidth,
          capture.imageHeight,
          capture.logicalBounds
        )
      : start;

  opts.assertRunnable();
  await focusTargetWindowIfNeeded(helper, target?.pid, req.windowId, useBackground);
  // Where the press lands is checked after the app came forward, so the check sees the windows
  // as they are when the event is posted.
  const pressed = pressedPoints(req.action, start, end);
  if (opts.pointGuard && pressed.length > 0) {
    const refusal = await opts.pointGuard(pressed);
    if (refusal) throw new Error(refusal);
  }
  // Checked again right before the OS event: Stop or pause may have come during the focus wait.
  opts.assertRunnable();
  const mouseRes = await helper.call<{ ok: boolean; error?: string }>('mouse_action', {
    type: req.action.replace('mouse_', ''),
    x: start.x,
    y: start.y,
    endX: end.x,
    endY: end.y,
    deltaX: req.delta_x,
    deltaY: req.delta_y,
    pid: target?.pid,
    targetMode: useBackground ? 'background' : 'foreground',
  });
  if (!mouseRes.ok && mouseRes.error) {
    throw new Error(mouseRes.error);
  }
}

async function executeKeyboardAction(opts: ExecuteDesktopActOptions): Promise<void> {
  const { helper, req, target, useBackground } = opts;
  opts.assertRunnable();
  await focusTargetWindowIfNeeded(helper, target?.pid, req.windowId, useBackground);
  opts.assertRunnable();
  const kbRes = await helper.call<{ ok: boolean; blockedSecureField?: boolean; error?: string }>(
    'keyboard_action',
    {
      type: req.action,
      text: req.text,
      key: req.key,
      modifiers: req.modifiers,
      pid: target?.pid,
      targetMode: useBackground ? 'background' : 'foreground',
    }
  );
  if (kbRes.blockedSecureField) {
    await opts.onSecureFieldBlocked();
    throw new Error(
      '[PAUSED] Focused input is a secure password field. Ask the user to enter credentials manually.'
    );
  }
  if (!kbRes.ok && kbRes.error) {
    throw new Error(kbRes.error);
  }
}

export interface ExecuteDesktopActOptions {
  helper: NativeHelperClient;
  captures: CaptureRegistry;
  /** The chat acting; screenshots of any other chat are refused. */
  owner: string;
  req: DesktopActRequest;
  target: ResolvedTargetApp | null;
  appLabel: string;
  useBackground: boolean;
  capturePostAction: () => Promise<DesktopCaptureResult>;
  /** Throws when the action may no longer run (stopped, paused, lease lost); called before each OS event. */
  assertRunnable: () => void;
  onSecureFieldBlocked: () => Promise<void>;
  /**
   * For input that moves the real pointer toward one app: a reason to refuse when a pressed
   * point would land on something else (null to go ahead). Absent: no check.
   */
  pointGuard?: (points: ScreenPointXY[]) => Promise<string | null>;
}

/**
 * Execute a focus, pointer, or keyboard desktop action and return a post-action screenshot.
 */
export async function executeDesktopAct(opts: ExecuteDesktopActOptions): Promise<DesktopActResult> {
  const { helper, req, target, appLabel, useBackground } = opts;

  if (req.action === 'focus_app') {
    opts.assertRunnable();
    await helper.call('focus_app', {
      pid: target?.pid ?? req.pid,
      appName: req.appName ?? target?.appName,
      windowId: req.windowId,
    });
    const screenshot = await opts.capturePostAction();
    return {
      kind: 'desktop_action_result',
      ok: true,
      appliedMode: 'foreground',
      message: `Focused ${appLabel}.`,
      targetApp: target ? { ...target, windowId: req.windowId } : undefined,
      screenshot,
    };
  }

  if (MOUSE_ACTIONS.has(req.action)) {
    await executePointerAction(opts);
  } else {
    await executeKeyboardAction(opts);
  }

  await new Promise((r) => setTimeout(r, 150));
  opts.assertRunnable();

  const screenshot = await opts.capturePostAction();
  return {
    kind: 'desktop_action_result',
    ok: true,
    appliedMode: useBackground ? 'background' : 'foreground',
    message: `Completed ${req.action} on ${appLabel}.`,
    targetApp: target ? { ...target, windowId: req.windowId } : undefined,
    screenshot,
  };
}
