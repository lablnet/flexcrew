import { z } from 'zod';
import type { MessageContent } from '@langchain/core/messages';
import { CoreTool } from '../base.js';
import type { DesktopCaptureResult } from '../../types/desktopControl.js';
import { formatCaptureResult, requireDesktopBridge } from './shared.js';

const desktopObserveSchema = z.object({
  action: z.enum(['list_displays', 'list_windows', 'capture', 'zoom']),
  target: z.enum(['display', 'window', 'region']).optional().describe('Capture target (defaults to window if windowId/appName provided, otherwise primary display)'),
  displayId: z.string().optional(),
  windowId: z.string().optional(),
  appName: z.string().optional().describe('Application name or bundle/process identifier to target'),
  region: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      width: z.number().positive(),
      height: z.number().positive(),
    })
    .optional()
    .describe('Logical bounds for region capture / zoom'),
  includeMinimized: z.boolean().optional(),
  includeCursor: z.boolean().optional(),
});

export class DesktopObserveTool extends CoreTool<typeof desktopObserveSchema> {
  name = 'desktop_observe';
  description =
    'Inspect the desktop screen: list displays, list open application windows, capture a display/window screenshot, or zoom into a region. Returns image pixels and a fresh screenshot_id for desktop_act.';
  schema = desktopObserveSchema;

  async _call(input: z.infer<typeof desktopObserveSchema>): Promise<MessageContent> {
    const { bridge, sessionName, signal } = requireDesktopBridge(this.name);
    const result = await bridge.observe(sessionName, input, signal);
    if (input.action === 'capture' || input.action === 'zoom') {
      return formatCaptureResult(result as DesktopCaptureResult);
    }
    return JSON.stringify(result);
  }
}
