import { z } from 'zod';
import { CoreTool } from '../base.js';
import { desktopUnavailable, getDesktopBridge } from '../../services/bridge/desktopBridge.js';

const desktopNotifySchema = z.object({
  title: z.string().describe('Notification title'),
  body: z.string().describe('Notification body text'),
});

export class DesktopNotifyTool extends CoreTool<typeof desktopNotifySchema> {
  name = 'desktop_notify';
  description =
    'Show a native OS notification (desktop app only). Useful when a background task completes.';
  schema = desktopNotifySchema;

  async _call({ title, body }: z.infer<typeof desktopNotifySchema>): Promise<string> {
    const bridge = getDesktopBridge();
    if (!bridge) return desktopUnavailable('desktop_notify');

    try {
      const ok = await bridge.notify(title, body);
      return ok ? `[OK] Notification shown: ${title}` : '[ERROR] Failed to show notification';
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return `[ERROR] desktop_notify failed: ${msg}`;
    }
  }
}