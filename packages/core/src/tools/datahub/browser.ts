import type { MessageContent } from '@langchain/core/messages';
import { CoreTool } from '../base.js';
import {
  BrowserCommandSchema,
  type BrowserCommand,
  type DataHubScreenshot,
} from '../../types/datahubBrowser.js';
import {
  getDataHubBrowserBridge,
  getDataHubBrowserContext,
} from '../../services/datahub/browserBridge.js';

export class DataHubBrowserTool extends CoreTool<typeof BrowserCommandSchema> {
  name = 'datahub_browser';
  description =
    'Control the visible DataHub browser: navigate, snapshot, screenshot, resize, popout, click, fill (also sets a <select> dropdown by option value or visible text; do not use keyboard input or mouse clicks on native dropdowns), scroll, wait, back; native mouse_move, mouse_click, mouse_drag, mouse_scroll, press_key and type_text. resize accepts device ("desktop" 1280x800, "tablet" 768x1024, or "mobile" 375x812) or custom width and height. popout toggles whether the browser window is detached (poppedOut: true/false). In Cowork and Code sidebars, use popout (or resize) so full desktop layouts are not squeezed into narrow sidebars. When finished with inspection in a popout window, automatically re-dock it with popout (poppedOut: false) so floating popouts are closed while the page remains active in the sidebar. scroll accepts pixels (default 700) and automatically returns a fresh screenshot. Mouse actions require screenshot_id and x/y in screenshot image pixels (drag also end_x/end_y). Native actions, scroll, and resize return a fresh screenshot and DOM snapshot automatically; inspect them to verify the outcome. Coordinate gestures are not reusable StepWright steps; use DOM targets for templates. Screenshot returns an actual PNG image of the current page viewport for visual inspection; snapshot returns structured DOM information. Snapshot returns observed CSS selectors and node refs. Use snapshot_id with refs. The user can take control of the page: your next action then waits until they give it back, and a result with control "returned" means the action was not performed, so use the new snapshot in it. No JavaScript execution is available. Every result says in `browser` which browser ran it (the user\'s own Chrome or the built-in browser, chosen in Settings); when you tell the user where you worked, name that one.';
  schema = BrowserCommandSchema;
  /** Execute only the supported browser action and expose screenshots as multimodal image blocks. */
  async _call(input: BrowserCommand): Promise<MessageContent> {
    const bridge = getDataHubBrowserBridge();
    const context = getDataHubBrowserContext();
    if (!bridge || !context)
      throw new Error(
        'Visible browser is available only in an active desktop session.'
      );
    const result = await bridge.command(context.sessionName, input, context.signal);
    const visual = result as { kind?: string; screenshot?: DataHubScreenshot; snapshot?: unknown; browser?: unknown };
    // The desktop says which browser ran the command (the user's Chrome or the built-in one).
    const ranIn = typeof visual?.browser === 'string' ? ` It ran in ${visual.browser}.` : '';
    if (input.action === 'screenshot' || visual?.kind === 'visual_result') {
      const screenshot = (
        input.action === 'screenshot' ? result : visual.screenshot
      ) as DataHubScreenshot;
      if (
        screenshot?.kind !== 'screenshot' ||
        !screenshot.dataUrl?.startsWith('data:image/png;base64,')
      ) {
        throw new Error('Browser did not return a valid PNG screenshot.');
      }
      return [
        {
          type: 'text',
          text: `Screenshot of the current browser viewport: ${screenshot.url} (${screenshot.width}×${screenshot.height}). screenshot_id=${screenshot.screenshot_id}; viewport CSS size ${screenshot.viewportWidth}×${screenshot.viewportHeight}. For mouse actions use this screenshot_id and x/y in the displayed image pixels. Use snapshot for element refs and selectors.${ranIn}${visual?.kind === 'visual_result' ? '\nAction dispatched; verify the outcome in this image and snapshot: ' + JSON.stringify(visual.snapshot) : ''}`,
        },
        { type: 'image_url', image_url: { url: screenshot.dataUrl } },
      ];
    }
    return JSON.stringify(result);
  }
}
