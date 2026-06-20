import { tools as anthropicTools } from '@langchain/anthropic';
import { tools as openaiTools } from '@langchain/openai';
import type { StructuredTool } from '@langchain/core/tools';
import type {
  DesktopCaptureResult,
  DesktopControlAdapterMode,
} from '../types/desktopControl.js';
import { getDesktopControlBridge, getDesktopControlContext } from '../services/bridge/desktopControlBridge.js';
import { executeNativeComputerAction } from '../services/desktopControl/nativeActionTranslator.js';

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
 * Build provider-native Computer Use tool definitions when requested and supported.
 */
export function buildProviderNativeComputerUseTool(
  modelId: string,
  executor: NativeComputerUseExecutor,
  mode: DesktopControlAdapterMode = 'auto'
): StructuredTool | null {
  const provider = detectNativeComputerUseProvider(modelId, mode);

  if (provider === 'anthropic') {
    const lower = modelId.toLowerCase();
    const isOpus45Plus =
      lower.includes('opus-4-5') || lower.includes('opus-4-6') || lower.includes('opus-4-7');
    const execute = async (action: unknown): Promise<string> => {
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
      execute: async (action: unknown) => {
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
