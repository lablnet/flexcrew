import { requiresNativeLinks } from './nativeLinkExtraction.js';
import { getDataHubBrowserBridge, getDataHubBrowserContext } from './browserBridge.js';
import { TabTemplate } from '../../types/datahub.js';
import { DataHubPostProcessor } from './postProcessor.js';

/** Execute real StepWright extraction; never substitute simulated records. */
export class StepWrightRunner {
  /** Execute through the host browser when present; otherwise require the real StepWright runtime. */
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
    const modName = 'stepwright';
    const stepwright = await import(modName).catch((cause: unknown) => {
      throw new Error(
        'StepWright runtime is unavailable. Extraction and template validation have not run.',
        { cause }
      );
    });
    if (typeof stepwright.runScraper !== 'function') {
      throw new Error('StepWright runtime does not expose runScraper; extraction has not run.');
    }
    const rows = await stepwright.runScraper(templates, { headless: options.headless ?? true });
    if (!Array.isArray(rows)) throw new Error('StepWright returned an unsupported result format.');
    return DataHubPostProcessor.normalizeRows(rows, options.schema);
  }
}
