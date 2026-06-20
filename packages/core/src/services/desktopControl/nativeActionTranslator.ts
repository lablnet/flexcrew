import type {
  DesktopActRequest,
  DesktopCaptureResult,
  DesktopControlBridge,
} from '../../types/desktopControl.js';
import { authorizeDesktopTarget } from '../../tools/desktopControl/shared.js';

type PointerBridgeAction =
  | 'click'
  | 'double_click'
  | 'triple_click'
  | 'right_click'
  | 'middle_click'
  | 'mouse_move'
  | 'mouse_down'
  | 'mouse_up';

const POINTER_ACTION_MAP: Record<string, PointerBridgeAction> = {
  left_click: 'click',
  click: 'click',
  double_click: 'double_click',
  triple_click: 'triple_click',
  right_click: 'right_click',
  middle_click: 'middle_click',
  mouse_move: 'mouse_move',
  move: 'mouse_move',
  left_mouse_down: 'mouse_down',
  left_mouse_up: 'mouse_up',
};

function extractCoordinate(action: Record<string, unknown>): [number, number] {
  return Array.isArray(action.coordinate)
    ? [Number(action.coordinate[0] ?? 0), Number(action.coordinate[1] ?? 0)]
    : [Number(action.x ?? 0), Number(action.y ?? 0)];
}

/**
 * Map a provider-native Computer Use action payload onto a unified DesktopActRequest.
 */
export function mapNativeActionToBridgeRequest(
  kind: string,
  action: Record<string, unknown>,
  screenshotId: string | undefined
): DesktopActRequest {
  const [x, y] = extractCoordinate(action);
  const mappedPointer = POINTER_ACTION_MAP[kind];
  if (mappedPointer) {
    return { action: mappedPointer, screenshot_id: screenshotId, x, y };
  }

  if (kind === 'left_click_drag' || kind === 'drag') {
    const end = Array.isArray(action.end_coordinate)
      ? [Number(action.end_coordinate[0]), Number(action.end_coordinate[1])]
      : [x, y];
    return { action: 'mouse_drag', screenshot_id: screenshotId, x, y, end_x: end[0], end_y: end[1] };
  }

  if (kind === 'scroll') {
    const dir = String(action.scroll_direction ?? 'down');
    const amt = Number(action.scroll_amount ?? 3);
    const deltaY = dir === 'up' ? amt : dir === 'down' ? -amt : 0;
    const deltaX = dir === 'left' ? -amt : dir === 'right' ? amt : 0;
    return { action: 'scroll', screenshot_id: screenshotId, x, y, delta_x: deltaX, delta_y: deltaY };
  }

  if (kind === 'type') {
    return { action: 'type_text', text: String(action.text ?? '') };
  }
  if (kind === 'key' || kind === 'keypress') {
    return { action: 'press_key', key: String(action.text ?? action.key ?? 'Return') };
  }
  if (kind === 'hold_key') {
    return {
      action: 'hold_key',
      key: String(action.text ?? action.key ?? 'Shift'),
      duration_ms: Number(action.duration ?? 1) * 1000,
    };
  }
  return { action: 'wait', duration_ms: Number(action.duration ?? 1) * 1000 };
}

/**
 * Translate a provider-native Computer Use action payload (Anthropic / OpenAI) into
 * DesktopControlBridge calls while enforcing FlexCrew's per-app approval policy.
 */
export async function executeNativeComputerAction(
  bridge: DesktopControlBridge,
  sessionName: string,
  action: Record<string, unknown>,
  lastScreenshotIdRef: { current?: string },
  signal?: AbortSignal
): Promise<DesktopCaptureResult> {
  const kind = String(action.action ?? action.type ?? 'screenshot');

  if (kind === 'screenshot') {
    const cap = (await bridge.observe(sessionName, { action: 'capture', target: 'display' }, signal)) as DesktopCaptureResult;
    lastScreenshotIdRef.current = cap.screenshot_id;
    return cap;
  }

  if (kind === 'zoom' && Array.isArray(action.region) && action.region.length === 4) {
    const [x1, y1, x2, y2] = action.region.map(Number);
    const cap = (await bridge.observe(
      sessionName,
      {
        action: 'zoom',
        target: 'region',
        region: { x: x1, y: y1, width: Math.max(1, x2 - x1), height: Math.max(1, y2 - y1) },
      },
      signal
    )) as DesktopCaptureResult;
    lastScreenshotIdRef.current = cap.screenshot_id;
    return cap;
  }

  if (!lastScreenshotIdRef.current) {
    const initial = (await bridge.observe(sessionName, { action: 'capture', target: 'display' }, signal)) as DesktopCaptureResult;
    lastScreenshotIdRef.current = initial.screenshot_id;
  }

  if (kind !== 'wait') {
    await authorizeDesktopTarget(
      bridge,
      { screenshot_id: lastScreenshotIdRef.current },
      `Native computer action: ${kind}`
    );
  }

  const res = await bridge.act(
    sessionName,
    mapNativeActionToBridgeRequest(kind, action, lastScreenshotIdRef.current),
    signal
  );
  if (res.screenshot) {
    lastScreenshotIdRef.current = res.screenshot.screenshot_id;
    return res.screenshot;
  }

  const fallback = (await bridge.observe(sessionName, { action: 'capture', target: 'display' }, signal)) as DesktopCaptureResult;
  lastScreenshotIdRef.current = fallback.screenshot_id;
  return fallback;
}
