import { registerQualityHandlers } from './qualityHandlers.js';
import { registerComparisonHandlers } from './comparisonHandlers.js';
import { registerTransformHandlers } from './transformHandlers.js';
import { StepWrightRunner } from '@flexcrew/core/services/datahub/stepwrightRunner.js';
import { assertExtractionRows } from '@flexcrew/core/services/datahub/templateValidation.js';
import {
  getTemplateHistory,
  resolveTemplateReview,
} from '@flexcrew/core/services/datahub/templateReviewService.js';
import type { IpcMainInvokeEvent } from 'electron';
import { BrowserBoundsSchema, BrowserControlSchema } from '@flexcrew/core/types/datahubBrowser.js';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import { runSavedTemplate } from '@flexcrew/core/services/datahub/templateRunService.js';
import { saveVerifiedTemplate } from '@flexcrew/core/services/datahub/templateService.js';
import { withDataHubBrowserContext } from '@flexcrew/core/services/datahub/browserBridge.js';
import { dataHubBrowser, type DataHubBrowserService } from '../browser/datahubBrowser.js';

/** Narrow IPC's dependency to the browser operations it actually needs. */
type BrowserHost = Pick<
  DataHubBrowserService,
  'state' | 'setBounds' | 'setOccluded' | 'open' | 'control' | 'builderAction' | 'builderTemplate' | 'tabAction' | 'setDevice' | 'popout' | 'dock'
>;

type Handle = (
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: any[]) => any
) => void;
type ActiveChat = { agentMode: string; sessionName: string } | null;

/** Route DataHub UI IPC requests to browser and catalog services; actions require the active chat. */
export function registerDataHubHandlers(
  handle: Handle,
  getState: () => ActiveChat,
  browser: BrowserHost = dataHubBrowser,
  onCatalogMutation?: () => void
): void {
  const running = new Map<string, AbortController>();
  /** Check that a browser request belongs to the currently active session. */
  const active = (name: string) => {
    const state = getState();
    return (
      (state?.agentMode === 'datahub' ||
        state?.agentMode === 'coding' ||
        state?.agentMode === 'build' ||
        state?.agentMode === 'cowork') &&
      state.sessionName === name
    );
  };
  /** Reject mutations/actions from a stale chat after mode or session switching. */
  const requireActive = (name: string) => {
    if (!active(name)) throw new Error('The requested DataHub chat is not active.');
  };
  /** Serialize explicit UI workflows and share cancellation across preview, save, and saved runs. */
  const withWorkflow = async <T>(
    name: string,
    operation: (signal: AbortSignal) => Promise<T>
  ): Promise<T> => {
    requireActive(name);
    if (running.has(name))
      throw new Error(
        'A template run is already active in this chat. Cancel it or wait for completion.'
      );
    const controller = new AbortController();
    running.set(name, controller);
    try {
      return await operation(controller.signal);
    } finally {
      running.delete(name);
    }
  };
  handle('datahub:browser-tab', (_event, name: string, input: unknown) => {
    requireActive(name);
    if (running.has(name))
      throw new Error('Finish or cancel the active template workflow before changing tabs.');
    return browser.tabAction(name, input);
  });
  handle('datahub:builder-action', (_event, name: string, input: unknown) => {
    requireActive(name);
    return browser.builderAction(name, input);
  });
  handle('datahub:builder-preview', (_event, name: string, input: unknown) =>
    withWorkflow(name, async (signal) => {
      const draft = await browser.builderTemplate(name, input);
      requireActive(name);
      return withDataHubBrowserContext(name, signal, async () => {
        const rows = await StepWrightRunner.runTemplates(draft.templates);
        assertExtractionRows(rows);
        return { ...draft, rows: rows.slice(0, 20), rowCount: rows.length };
      });
    })
  );
  handle('datahub:builder-save', (_event, name: string, input: unknown) =>
    withWorkflow(name, async (signal) => {
      const draft = await browser.builderTemplate(name, input);
      requireActive(name);
      return withDataHubBrowserContext(name, signal, () =>
        saveVerifiedTemplate({ name: draft.name, url: draft.sourceUrl, templates: draft.templates })
      );
    })
  );
  handle('datahub:delete-template', async (_event, name: string, id: string) => {
    requireActive(name);
    await getStorageProvider().datahub.deleteTemplate(id);
    onCatalogMutation?.();
  });
  handle('datahub:delete-dataset', async (_event, name: string, id: string) => {
    requireActive(name);
    await getStorageProvider().datahub.deleteDataset(id);
    onCatalogMutation?.();
  });
  handle('datahub:template-history', (_event, id: string) => getTemplateHistory(id));
  handle('datahub:review-template', (_event, name: string, reviewId: string, decision: unknown) => {
    requireActive(name);
    if (decision !== 'approve' && decision !== 'reject')
      throw new Error('Invalid review decision.');
    return resolveTemplateReview(reviewId, decision);
  });
  registerComparisonHandlers(handle);
  registerQualityHandlers(handle, requireActive, onCatalogMutation);
  registerTransformHandlers(handle, requireActive, onCatalogMutation);
  handle('datahub:get-template', async (_event, id: string) => getStorageProvider().datahub.getTemplate(id));
  handle(
    'datahub:get-dataset',
    (_event, id: unknown, runId?: unknown, offset: unknown = 0, limit: unknown = 100, search?: unknown) => {
      if (typeof id !== 'string' || !id) throw new Error('Invalid dataset id.');
      if (runId !== undefined && typeof runId !== 'string') throw new Error('Invalid run id.');
      if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0) throw new Error('Invalid row offset.');
      if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Invalid row limit.');
      if (search !== undefined && typeof search !== 'string') throw new Error('Invalid search query.');
      return getStorageProvider().datahub.getDatasetView!(id, runId, offset, limit, search);
    }
  );
  handle('datahub:browser-occlude', (_event, name: unknown, occluded: unknown) => {
    if (typeof name !== 'string' || typeof occluded !== 'boolean') throw new Error('Invalid occlusion request.');
    browser.setOccluded(name, occluded);
  });
  handle('datahub:browser-bounds', (event, name: string, bounds: unknown) => {
    const parsed = BrowserBoundsSchema.parse(bounds);
    if (parsed && !active(name)) return null;
    const zoom = event.sender.getZoomFactor();
    return browser.setBounds(
      name,
      parsed
        ? {
            x: parsed.x * zoom,
            y: parsed.y * zoom,
            width: parsed.width * zoom,
            height: parsed.height * zoom,
          }
        : null
    );
  });
  handle('datahub:browser-state', (_event, name: string) =>
    active(name) ? browser.state(name) : null
  );
  handle('datahub:browser-open', async (_event, name: string, url: string) => {
    requireActive(name);
    return browser.open(name, url);
  });
  handle('datahub:browser-control', async (_event, name: string, action: unknown) => {
    requireActive(name);
    const parsed = BrowserControlSchema.parse(action);
    if (parsed === 'cancel-run') running.get(name)?.abort();
    return browser.control(name, parsed);
  });
  handle('datahub:browser-device', async (_event, name: string, device: unknown, width?: unknown, height?: unknown) => {
    requireActive(name);
    if (typeof device !== 'string' || !['desktop', 'tablet', 'mobile', 'custom'].includes(device)) {
      throw new Error('Invalid browser device mode.');
    }
    const safeWidth = typeof width === 'number' && Number.isFinite(width) ? Math.max(240, Math.min(4096, Math.round(width))) : undefined;
    const safeHeight = typeof height === 'number' && Number.isFinite(height) ? Math.max(240, Math.min(4096, Math.round(height))) : undefined;
    return browser.setDevice(name, device as 'desktop' | 'tablet' | 'mobile' | 'custom', safeWidth, safeHeight);
  });
  handle('datahub:run-template', (_event, name: string, id: string) =>
    withWorkflow(name, async (signal) => {
      const template = await getStorageProvider().datahub.getTemplate(id);
      if (!template) throw new Error(`StepWright template not found: ${id}`);
      // Explicit user Run resumes control; agent tool calls continue to respect manual pauses.
      await browser.control(name, 'resume');
      requireActive(name);
      return withDataHubBrowserContext(name, signal, () => runSavedTemplate(id));
    })
  );
  handle('datahub:save-recording', async (_event, name: string, title: string) => {
    requireActive(name);
    const state = await browser.control(name, 'stop-recording');
    if (!state.recordedTemplates.length) throw new Error('No recorded interactions to save.');
    await browser.control(name, 'resume');
    return withDataHubBrowserContext(name, undefined, async () =>
      JSON.stringify(
        await saveVerifiedTemplate({
          name: title || 'Recorded browser flow',
          url: state.url,
          templates: state.recordedTemplates,
        })
      )
    );
  });
}
