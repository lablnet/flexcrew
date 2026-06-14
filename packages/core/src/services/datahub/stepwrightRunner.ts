import { requiresNativeLinks } from './nativeLinkExtraction.js';
import { getDataHubBrowserBridge, getDataHubBrowserContext } from './browserBridge.js';
import { TabTemplate } from '../../types/datahub.js';
import { DataHubPostProcessor } from './postProcessor.js';
import { runPlaywrightTemplates } from './playwrightRunner.js';

/** Execute real StepWright extraction; never substitute simulated records. */
export class StepWrightRunner {
  /** Execute through the host browser when present; otherwise run via standalone Playwright. */
  static async runTemplates(
    templates: TabTemplate[],
    options: {
      headless?: boolean;
      schema?: Record<string, 'string' | 'number' | 'boolean' | 'date'>;
    } = {}
  ): Promise<Array<Record<string, unknown>>> {
    const context = getDataHubBrowserContext();
    const bridge = context?.bridge ?? getDataHubBrowserBridge();
    if (bridge && context) {
      const rows = await bridge.execute(context.sessionName, templates, context.signal);
      return DataHubPostProcessor.normalizeRows(rows, options.schema);
    }
    if (requiresNativeLinks(templates))
      throw new Error(
        'Linked-page follow steps require the DataHub desktop native adapter; the external StepWright runtime does not support this extension.'
      );
    return runPlaywrightTemplates(templates, {
      headless: options.headless,
      schema: options.schema,
      signal: context?.signal,
    });
  }
}
