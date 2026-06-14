import { tools as anthropicTools } from '@langchain/anthropic';
import { tools as openaiTools } from '@langchain/openai';
import type { StructuredTool } from '@langchain/core/tools';
import type {
  DesktopBounds,
  DesktopCaptureResult,
  DesktopControlAdapterMode,
  DesktopControlBridge,
} from '../types/desktopControl.js';
import { getDesktopControlBridge, getDesktopControlContext } from '../services/bridge/desktopControlBridge.js';
import { authorizeDesktopTarget } from '../tools/desktopControl/shared.js';

/**
 * Convert normalized 0–999 Gemini coordinates to image pixel coordinates.
 */
export function denormalizeGeminiCoordinate(
  normalized: number,
  dimensionPx: number
): number {
  const clamped = Math.max(0, Math.min(999, normalized));
  return Math.floor((clamped / 1000) * dimensionPx);
}

/**
 * Convert image pixel coordinates inside a captured bounds rectangle to global OS logical points.
 */
export function imagePixelToLogicalPoint(
  imgX: number,
  imgY: number,
  imageWidth: number,
  imageHeight: number,
  logicalBounds: DesktopBounds
): { x: number; y: number } {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const clampedX = Math.max(0, Math.min(safeW - 1, imgX));
  const clampedY = Math.max(0, Math.min(safeH - 1, imgY));
  return {
    x: Math.round(logicalBounds.x + (clampedX / safeW) * logicalBounds.width),
    y: Math.round(logicalBounds.y + (clampedY / safeH) * logicalBounds.height),
  };
}

/**
 * Determine whether a model ID supports a provider-native Computer Use tool schema.
 */
export function detectNativeComputerUseProvider(
  modelId: string,
  mode: DesktopControlAdapterMode = 'auto'
): 'anthropic' | 'openai' | 'unified' {
  if (mode === 'unified') return 'unified';
  const lower = modelId.toLowerCase();
  if (
    lower.startsWith('anthropic:') &&
    (lower.includes('claude-3-7') || lower.includes('claude-sonnet-4') || lower.includes('claude-opus-4') || lower.includes('claude-4'))
  ) {
    return 'anthropic';
  }
  if (lower.startsWith('openai:') && lower.includes('computer-use')) {
    return 'openai';
  }
  return 'unified';
}

export interface NativeComputerUseExecutor {
  displayWidthPx: number;
  displayHeightPx: number;
  onAction: (action: Record<string, unknown>) => Promise<DesktopCaptureResult>;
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

  const coord = Array.isArray(action.coordinate)
    ? [Number(action.coordinate[0] ?? 0), Number(action.coordinate[1] ?? 0)]
    : [Number(action.x ?? 0), Number(action.y ?? 0)];

  if (kind !== 'wait') {
    await authorizeDesktopTarget(
      bridge,
      { screenshot_id: lastScreenshotIdRef.current },
      `Native computer action: ${kind}`
    );
  }

  const mapAction = (): Parameters<DesktopControlBridge['act']>[1] => {
    switch (kind) {
      case 'left_click':
      case 'click':
        return { action: 'click', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'double_click':
        return { action: 'double_click', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'triple_click':
        return { action: 'triple_click', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'right_click':
        return { action: 'right_click', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'middle_click':
        return { action: 'middle_click', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'mouse_move':
      case 'move':
        return { action: 'mouse_move', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'left_mouse_down':
        return { action: 'mouse_down', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'left_mouse_up':
        return { action: 'mouse_up', screenshot_id: lastScreenshotIdRef.current, x: coord[0], y: coord[1] };
      case 'left_click_drag':
      case 'drag': {
        const end = Array.isArray(action.end_coordinate)
          ? [Number(action.end_coordinate[0]), Number(action.end_coordinate[1])]
          : coord;
        return {
          action: 'mouse_drag',
          screenshot_id: lastScreenshotIdRef.current,
          x: coord[0],
          y: coord[1],
          end_x: end[0],
          end_y: end[1],
        };
      }
      case 'scroll': {
        const dir = String(action.scroll_direction ?? 'down');
        const amt = Number(action.scroll_amount ?? 3);
        const deltaY = dir === 'up' ? amt : dir === 'down' ? -amt : 0;
        const deltaX = dir === 'left' ? -amt : dir === 'right' ? amt : 0;
        return {
          action: 'scroll',
          screenshot_id: lastScreenshotIdRef.current,
          x: coord[0],
          y: coord[1],
          delta_x: deltaX,
          delta_y: deltaY,
        };
      }
      case 'type':
        return { action: 'type_text', text: String(action.text ?? '') };
      case 'key':
      case 'keypress':
        return { action: 'press_key', key: String(action.text ?? action.key ?? 'Return') };
      case 'hold_key':
        return {
          action: 'hold_key',
          key: String(action.text ?? action.key ?? 'Shift'),
          duration_ms: Number(action.duration ?? 1) * 1000,
        };
      case 'wait':
      default:
        return { action: 'wait', duration_ms: Number(action.duration ?? 1) * 1000 };
    }
  };

  const res = await bridge.act(sessionName, mapAction(), signal);
  if (res.screenshot) {
    lastScreenshotIdRef.current = res.screenshot.screenshot_id;
    return res.screenshot;
  }
  const fallback = (await bridge.observe(sessionName, { action: 'capture', target: 'display' }, signal)) as DesktopCaptureResult;
  lastScreenshotIdRef.current = fallback.screenshot_id;
  return fallback;
}

/**
 * Build provider-native Computer Use tool definitions when requested and supported.
 */
export function buildProviderNativeComputerUseTool(
  modelId: string,
  executor: NativeComputerUseExecutor,
  mode: DesktopControlAdapterMode = 'auto'
): StructuredTool | null {
  const provider = detectNativeComputerUseProvider(modelId, mode);

  if (provider === 'anthropic') {
    const isOpus45Plus =
      modelId.toLowerCase().includes('opus-4-5') ||
      modelId.toLowerCase().includes('opus-4-6') ||
      modelId.toLowerCase().includes('opus-4-7');
    const execute = async (action: any): Promise<string> => {
      const capture = await executor.onAction(action as Record<string, unknown>);
      return capture.dataUrl;
    };
    if (isOpus45Plus) {
      return anthropicTools.computer_20251124({
        displayWidthPx: executor.displayWidthPx,
        displayHeightPx: executor.displayHeightPx,
        enableZoom: true,
        execute,
      }) as unknown as StructuredTool;
    }
    return anthropicTools.computer_20250124({
      displayWidthPx: executor.displayWidthPx,
      displayHeightPx: executor.displayHeightPx,
      execute,
    }) as unknown as StructuredTool;
  }

  if (provider === 'openai') {
    return openaiTools.computerUse({
      displayWidth: executor.displayWidthPx,
      displayHeight: executor.displayHeightPx,
      environment: 'mac',
      execute: async (action: any) => {
        const capture = await executor.onAction(action as Record<string, unknown>);
        return capture.dataUrl;
      },
    }) as unknown as StructuredTool;
  }

  return null;
}

/**
 * Create a scoped native Computer Use tool bound to the active DesktopControlBridge if applicable.
 */
export function createScopedNativeComputerUseTool(
  modelId: string,
  mode: DesktopControlAdapterMode = 'auto',
  fallbackSessionName = 'default'
): StructuredTool | null {
  const lastScreenshotIdRef: { current?: string } = {};
  return buildProviderNativeComputerUseTool(
    modelId,
    {
      displayWidthPx: 1600,
      displayHeightPx: 1000,
      onAction: async (action) => {
        const bridge = getDesktopControlBridge();
        if (!bridge) {
          throw new Error('Desktop Control bridge is unavailable.');
        }
        const ctx = getDesktopControlContext();
        return executeNativeComputerAction(
          bridge,
          ctx?.sessionName ?? fallbackSessionName,
          action,
          lastScreenshotIdRef,
          ctx?.signal
        );
      },
    },
    mode
  );
}
