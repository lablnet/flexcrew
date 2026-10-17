import { z } from 'zod';
import { CoreTool } from '../base.js';
import { desktopUnavailable, getDesktopBridge } from '../../services/bridge/desktopBridge.js';
import { parseBrowserUrl } from '../../services/browser/background/urlGuard.js';

const openUrlSchema = z.object({
  url: z.string().describe('URL to open in the default browser'),
});

export class OpenUrlTool extends CoreTool<typeof openUrlSchema> {
  name = 'open_url';
  description = 'Open a URL in the system default browser (desktop app only).';
  schema = openUrlSchema;

  async _call({ url }: z.infer<typeof openUrlSchema>): Promise<string> {
    const bridge = getDesktopBridge();
    if (!bridge) return desktopUnavailable('open_url');

    let safeUrl: string;
    try {
      safeUrl = parseBrowserUrl(url).url;
    } catch (e: unknown) {
      return `[DENIED] ${e instanceof Error ? e.message : String(e)}`;
    }

    try {
      const ok = await bridge.openUrl(safeUrl);
      return ok ? `[OK] Opened ${safeUrl} in default browser` : `[ERROR] Failed to open ${safeUrl}`;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return `[ERROR] open_url failed: ${msg}`;
    }
  }
}