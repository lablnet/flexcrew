import type { DesktopActRequest, DesktopActResult, DesktopCaptureResult } from '@flexcrew/core/types/desktopControl.js';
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

async function executePointerAction(
  helper: NativeHelperClient,
  captures: CaptureRegistry,
  req: DesktopActRequest,
  target: ResolvedTargetApp | null,
  useBackground: boolean
): Promise<void> {
  const capture = await captures.getFreshCaptureOrThrow(req.screenshot_id, helper);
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

  await focusTargetWindowIfNeeded(helper, target?.pid, req.windowId, useBackground);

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

async function executeKeyboardAction(
  helper: NativeHelperClient,
  req: DesktopActRequest,
  target: ResolvedTargetApp | null,
  useBackground: boolean,
  onSecureFieldBlocked: () => Promise<void>
): Promise<void> {
  await focusTargetWindowIfNeeded(helper, target?.pid, req.windowId, useBackground);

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
    await onSecureFieldBlocked();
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
  req: DesktopActRequest;
  target: ResolvedTargetApp | null;
  appLabel: string;
  useBackground: boolean;
  capturePostAction: () => Promise<DesktopCaptureResult>;
  assertRunnable: () => void;
  onSecureFieldBlocked: () => Promise<void>;
}

/**
 * Execute a focus, pointer, or keyboard desktop action and return a post-action screenshot.
 */
export async function executeDesktopAct(opts: ExecuteDesktopActOptions): Promise<DesktopActResult> {
  const { helper, captures, req, target, appLabel, useBackground } = opts;

  if (req.action === 'focus_app') {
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
    await executePointerAction(helper, captures, req, target, useBackground);
  } else {
    await executeKeyboardAction(helper, req, target, useBackground, opts.onSecureFieldBlocked);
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
