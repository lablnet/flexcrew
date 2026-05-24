import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { assertApplicationSender } from './ipcSecurity.js';
import { registerDataHubHandlers } from './ipc/datahubHandlers.js';
import { registerDataHubScheduleHandlers } from './ipc/datahubScheduleHandlers.js';
import { registerFinanceHandlers } from './ipc/financeHandlers.js';
import { registerSettingsHandlers } from './ipc/settingsHandlers.js';
import { registerSessionIpcHandlers } from './ipc/sessionHandlers.js';
import { registerWorkspaceIpcHandlers } from './ipc/workspaceHandlers.js';
import { registerTaskAndScheduleHandlers } from './ipc/taskHandlers.js';
import { getDataHubScheduleRunner } from './datahub/scheduleRunner.js';
import {
  askFinance,
  selectFinanceWorkspace,
  getCurrentState,
} from './agentHost.js';
import {
  listDatasets,
  listExtractionTemplates,
} from '@flexcrew/core/services/datahub/datasetStore.js';
import { exportDatasetToFile } from '@flexcrew/core/services/datahub/exportService.js';
import { exportComparisonToFile } from '@flexcrew/core/services/datahub/exportComparisonService.js';
import {
  pickAttachmentFiles,
  pickAttachmentDirectory,
  stageAttachmentBlobs,
  readAttachmentPreview,
} from './attachmentHandlers.js';
import { parentFromEvent } from './dialogUtils.js';
import type { StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
import { exportDesignToFile, getDesignDocument, patchDesignDocument } from './designHandlers.js';

export function registerIpcHandlers(): void {
  const handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => {
    ipcMain.handle(channel, (event, ...args) => {
      assertApplicationSender(event);
      return handler(event, ...args);
    });
  };

  // Modularized domain registries
  registerDataHubHandlers(handle, getCurrentState, undefined, () => getDataHubScheduleRunner().refresh());
  registerDataHubScheduleHandlers(handle, getCurrentState);
  registerFinanceHandlers(handle, () => !!getCurrentState()?.processing);
  registerSettingsHandlers(handle);
  registerSessionIpcHandlers(handle);
  registerWorkspaceIpcHandlers(handle);
  registerTaskAndScheduleHandlers(handle);

  // Finance context actions
  handle('finance:select', (_event, id: string) => selectFinanceWorkspace(id));
  handle('finance:ask', (_event, id: string, revision: number, question: string) => askFinance(id, revision, question));

  // Attachment operations
  handle('attachments:pick-files', async (event, sessionName: string) => {
    return pickAttachmentFiles(sessionName, parentFromEvent(event));
  });

  handle('attachments:pick-directory', async (event, sessionName: string) => {
    return pickAttachmentDirectory(sessionName, parentFromEvent(event));
  });

  handle('attachments:stage-blobs', (_e, sessionName: string, blobs: StagedAttachmentInput[]) => {
    return stageAttachmentBlobs(sessionName, blobs);
  });

  handle('attachments:read-preview', (_e, storedPath: string) => {
    return readAttachmentPreview(storedPath);
  });

  // Design canvas operations
  handle('design:get-document', () => {
    const state = getCurrentState();
    if (!state) return null;
    return getDesignDocument(state.sessionName);
  });

  handle('design:export', async (_e, format: DesignExportFormat) => {
    const state = getCurrentState();
    if (!state) return null;
    return exportDesignToFile(state.sessionName, format);
  });

  handle('design:patch-canvas', (_e, patch: import('@flexcrew/core/types/design.js').DesignCanvasPatch) => {
    const state = getCurrentState();
    if (!state) return null;
    return patchDesignDocument(state.sessionName, patch);
  });

  // DataHub dataset/comparison exports
  handle('datahub:list-datasets', () => listDatasets());
  handle('datahub:list-templates', () => listExtractionTemplates());

  handle('datahub:export-dataset', async (_e, datasetId: string, format: import('@flexcrew/core/types/datahub.js').ExportFormat) => {
    const state = getCurrentState();
    const exportDir = state?.projectRoot || process.cwd();
    return exportDatasetToFile(datasetId, format, exportDir);
  });

  handle('datahub:export-comparison', async (_e, options: import('@flexcrew/core/types/datahubComparison.js').ExportComparisonOptions) => {
    const state = getCurrentState();
    const exportDir = options.outputDir || state?.projectRoot || process.cwd();
    return exportComparisonToFile({ ...options, outputDir: exportDir });
  });
}
