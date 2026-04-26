import { z } from 'zod';
import { CoreTool } from '../base.js';
import { desktopUnavailable, getDesktopBridge } from '../../services/bridge/desktopBridge.js';

const copyToClipboardSchema = z.object({
  text: z.string().describe('Text to copy to the system clipboard'),
});

export class CopyToClipboardTool extends CoreTool<typeof copyToClipboardSchema> {
  name = 'copy_to_clipboard';
  description = 'Copy text to the system clipboard (desktop app only).';
  schema = copyToClipboardSchema;

  async _call({ text }: z.infer<typeof copyToClipboardSchema>): Promise<string> {
    const bridge = getDesktopBridge();
    if (!bridge) return desktopUnavailable('copy_to_clipboard');

    try {
      const ok = await bridge.copyToClipboard(text);
      const preview = text.length > 80 ? `${text.slice(0, 80)}…` : text;
      return ok ? `[OK] Copied to clipboard: ${preview}` : '[ERROR] Failed to copy to clipboard';
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return `[ERROR] copy_to_clipboard failed: ${msg}`;
    }
  }
}