import { z } from 'zod';
import { CoreTool } from '../base.js';
import { authorizeDesktopTarget, requireDesktopBridge } from './shared.js';

const desktopAccessibilitySchema = z.object({
  action: z.enum(['inspect_tree', 'ax_action']),
  pid: z.number().int().positive().optional(),
  windowId: z.string().optional(),
  appName: z.string().optional(),
  maxDepth: z.number().int().min(1).max(24).optional(),
  maxNodes: z.number().int().min(1).max(500).optional(),
  filterRole: z.string().optional(),
  refId: z.string().optional().describe('Opaque element refId returned by inspect_tree'),
  axAction: z.enum(['press', 'set_value', 'focus', 'scroll']).optional(),
  value: z.string().optional(),
});

export class DesktopAccessibilityTool extends CoreTool<typeof desktopAccessibilitySchema> {
  name = 'desktop_accessibility';
  description =
    'Inspect native OS UI Accessibility tree (AXUIElement / Windows UIA / AT-SPI2) for an application window and perform zero-cursor semantic actions (press, set_value, focus). Prefer this over blind pixel clicking for standard UI controls; use desktop_observe + desktop_act for custom-rendered canvases like Unity Game View.';
  schema = desktopAccessibilitySchema;

  async _call(input: z.infer<typeof desktopAccessibilitySchema>): Promise<string> {
    const { bridge, sessionName, signal } = requireDesktopBridge(this.name);
    if (input.action === 'ax_action') {
      await authorizeDesktopTarget(
        bridge,
        { pid: input.pid, windowId: input.windowId, appName: input.appName, sessionName },
        `Accessibility ${input.axAction ?? 'action'} on ref=${input.refId ?? 'unknown'}`
      );
    }
    const result = await bridge.accessibility(sessionName, input, signal);
    return JSON.stringify(result);
  }
}
