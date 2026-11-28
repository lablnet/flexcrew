import { z } from 'zod';
import type { MessageContent } from '@langchain/core/messages';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { authorizeDesktopTarget, formatCaptureResult, requireDesktopBridge } from './shared.js';

const desktopActSchema = z.object({
  action: z.enum([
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
    'type_text',
    'press_key',
    'hold_key',
    'wait',
    'focus_app',
  ]),
  screenshot_id: z
    .string()
    .optional()
    .describe('Latest screenshot_id from desktop_observe or previous desktop_act'),
  x: z.number().finite().min(0).optional(),
  y: z.number().finite().min(0).optional(),
  end_x: z.number().finite().min(0).optional(),
  end_y: z.number().finite().min(0).optional(),
  delta_x: z.number().finite().optional(),
  delta_y: z.number().finite().optional(),
  text: z.string().max(10000).optional(),
  key: z.string().max(64).optional(),
  modifiers: z.array(z.enum(['Control', 'Alt', 'Shift', 'Meta'])).max(4).optional(),
  duration_ms: z.number().int().min(10).max(10000).optional(),
  pid: z.number().int().positive().optional(),
  windowId: z.string().optional(),
  appName: z.string().optional(),
  focusMode: z.enum(['auto', 'background', 'foreground']).optional(),
  restoreFocus: z.boolean().optional(),
});

export class DesktopActTool extends CoreTool<typeof desktopActSchema> {
  name = 'desktop_act';
  description =
    'Execute mouse, keyboard, wait, or focus actions on an approved desktop application and automatically return a fresh verification screenshot. Mouse actions require screenshot_id and x/y in the screenshot image pixel space. Sensitive password fields and blocked apps are refused.';
  schema = desktopActSchema;

  async _call(input: z.infer<typeof desktopActSchema>): Promise<MessageContent> {
    const { bridge, sessionName, signal } = requireDesktopBridge(this.name);
    const parent = getParentAgentContext();
    const defaultFocusMode = parent?.agent.config.desktopControlFocusMode ?? 'auto';

    if (input.action !== 'wait') {
      await authorizeDesktopTarget(
        bridge,
        {
          pid: input.pid,
          windowId: input.windowId,
          appName: input.appName,
          screenshot_id: input.screenshot_id,
          sessionName,
        },
        `${input.action}${input.key ? ` (${input.key})` : ''}${input.text ? ` (type ${input.text.length} chars)` : ''}`
      );
    }

    const result = await bridge.act(
      sessionName,
      {
        ...input,
        focusMode: input.focusMode ?? defaultFocusMode,
      },
      signal
    );

    if (result.screenshot) {
      return formatCaptureResult(
        result.screenshot,
        `[Action=${input.action} appliedMode=${result.appliedMode}] ${result.message}`
      );
    }
    return JSON.stringify(result);
  }
}
