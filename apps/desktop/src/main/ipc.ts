import { registerFinanceHandlers } from './ipc/financeHandlers.js';
import { registerSettingsHandlers } from './ipc/settingsHandlers.js';
import { getDataHubScheduleRunner } from './datahub/scheduleRunner.js';
import { registerDataHubScheduleHandlers } from './ipc/datahubScheduleHandlers.js';
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { assertApplicationSender } from './ipcSecurity.js';
import { registerDataHubHandlers } from './ipc/datahubHandlers.js';
import {
  initAgent,
  askFinance,
  sideChat,
  selectFinanceWorkspace,
  listSessions,
  switchSession,
  createSession,
  sendMessage,
  interruptAgent,
  resolveApproval,
  resolveQA,
  cancelQA,
  getCurrentState,
  listSlashCommands,
  setAgentMode,
  addConnectedFolders,
  addCoworkFolders,
  removeCoworkFolder,
  setCoworkPrimaryFolder,
  selectCoworkProject,
  createCoworkProject,
  updateCoworkProject,
  deleteCoworkProjectById,
  importCoworkFromChat,
  pickProjectRoot,
  setCoworkWorkspace,
  setCodeWorkspace,
  setDesignWorkspace,
  applyWorkspaceFolder,
  setPermissionMode,
  saveScheduledTask,
  removeScheduledTask,
  runScheduleById,
  getScheduleRuns,
  viewScheduleRunById,
  clearViewingScheduleRun,
  listFolderFiles,
  readWorkspaceFile,
} from './agentHost.js';
import { shell } from 'electron';
import {
  listDatasets,
  listExtractionTemplates,
} from '@flexcrew/core/services/datahub/datasetStore.js';
import { exportDatasetToFile } from '@flexcrew/core/services/datahub/exportService.js';
import { exportComparisonToFile } from '@flexcrew/core/services/datahub/exportComparisonService.js';
import {
  pickAttachmentFiles,
  pickAttachmentDirectory,
  pickWorkspaceFolderDialog,
  pickWorkspaceFoldersDialog,
  stageAttachmentBlobs,
  readAttachmentPreview,
} from './attachmentHandlers.js';
import type { StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ScheduleInput } from '../shared/types/workspace.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
import { exportDesignToFile, getDesignDocument, patchDesignDocument } from './designHandlers.js';
import { parentFromEvent } from './dialogUtils.js';
import { listBackgroundTasks, stopBackgroundTaskById } from '@flexcrew/core/tools/task/taskManager.js';
import type { SideChatRequest } from '../shared/types/sideChat.js';

export function registerIpcHandlers(): void {
  const watchedSideChatOwners = new WeakSet<IpcMainInvokeEvent['sender']>();
  const handle = (channel: string, handler: (event:IpcMainInvokeEvent,...args:any[])=>any) => {
    ipcMain.handle(channel,(event,...args)=>{assertApplicationSender(event);return handler(event,...args);});
  };
  registerDataHubHandlers(handle,getCurrentState,undefined,()=>getDataHubScheduleRunner().refresh());
  registerDataHubScheduleHandlers(handle,getCurrentState);
  registerFinanceHandlers(handle, () => !!getCurrentState()?.processing);
  registerSettingsHandlers(handle);
  handle('side-chat:send', (event, request: SideChatRequest) =>
    sideChat.send(event.sender.id, request, update => {
      if (!event.sender.isDestroyed()) event.sender.send('side-chat:update', update);
    }));
  handle('side-chat:stop', (event, id: string) => sideChat.stop(event.sender.id, id));
  handle('side-chat:discard', (event, id: string) => sideChat.discard(event.sender.id, id));
  handle('finance:select', (_event, id: string) => selectFinanceWorkspace(id));
  handle('finance:ask', (_event, id: string, revision: number, question: string) => askFinance(id, revision, question));
  handle('agent:init', async (event, projectRoot?: string) => {
    // Reinitializing the renderer also ends any branch owned by its previous page.
    const { sender } = event;
    if (!watchedSideChatOwners.has(sender)) {
      const owner = sender.id;
      watchedSideChatOwners.add(sender);
      sender.once('destroyed', () => void sideChat.detach(owner));
    }
    await sideChat.detach();
    return initAgent(projectRoot);
  });

  handle('agent:list-sessions', () => listSessions());

  handle('agent:switch-session', async (_e, name: string) => {
    return switchSession(name);
  });

  handle('agent:new-session', async (_e, mode?: AgentMode) => {
    return createSession(mode);
  });

  handle(
    'agent:send-message',
    async (
      _e,
      text: string,
      attachmentInputs?: StagedAttachmentInput[],
      existingAttachments?: import('@flexcrew/core/types/attachment.js').MessageAttachment[],
    ) => {
      await sendMessage(text, attachmentInputs, existingAttachments);
      return getCurrentState();
    },
  );

  handle('agent:interrupt', () => {
    interruptAgent();
    return getCurrentState();
  });

  handle('agent:approve', (_e, id: string, choice: 'once' | 'always' | 'deny') => {
    resolveApproval(id, choice);
  });

  handle('agent:qa-submit', (_e, id: string, answers: Record<string, string>) => {
    resolveQA(id, answers);
  });

  handle('agent:qa-cancel', (_e, id: string) => {
    cancelQA(id);
  });

  handle('agent:get-state', () => getCurrentState());

  handle('agent:list-commands', () => listSlashCommands());

  handle('agent:set-mode', async (_e, mode: AgentMode) => {
    return setAgentMode(mode);
  });

  handle('agent:add-connected-folders', async (_e, folders: string[]) => {
    return addConnectedFolders(folders);
  });

  handle('agent:set-cowork-workspace', async (_e, folder: string) => {
    return setCoworkWorkspace(folder);
  });

  handle('agent:set-code-workspace', async (_e, folder: string) => {
    return setCodeWorkspace(folder);
  });

  handle('agent:set-design-workspace', async (_e, folder: string) => {
    return setDesignWorkspace(folder);
  });

  handle('agent:apply-workspace-folder', async (_e, mode: AgentMode, folder: string) => {
    return applyWorkspaceFolder(mode, folder);
  });

  handle('agent:select-cowork-project', async (_e, id: string) => {
    return selectCoworkProject(id);
  });

  handle('agent:create-cowork-project', async (_e, name?: string, options?: {
    description?: string;
    instructions?: string;
    workDir?: string;
    source?: 'scratch' | 'import' | 'existing';
  }) => {
    return createCoworkProject(name ?? '', options);
  });

  handle('agent:update-cowork-project', async (_e, project: CoworkProject) => {
    return updateCoworkProject(project);
  });

  handle('agent:delete-cowork-project', async (_e, id: string) => {
    return deleteCoworkProjectById(id);
  });

  handle('agent:import-cowork-from-chat', async (_e, sessionName?: string) => {
    return importCoworkFromChat(sessionName);
  });

  handle('agent:set-permission-mode', async (_e, mode: PermissionMode) => {
    return setPermissionMode(mode);
  });

  handle('agent:save-schedule', async (_e, input: ScheduleInput) => {
    return saveScheduledTask(input);
  });

  handle('agent:delete-schedule', async (_e, id: string) => {
    return removeScheduledTask(id);
  });

  handle('agent:run-schedule', async (_e, id: string) => {
    return runScheduleById(id);
  });

  handle('agent:get-schedule-runs', (_e, scheduleId: string) => {
    return getScheduleRuns(scheduleId);
  });

  handle('agent:view-schedule-run', async (_e, runId: string) => {
    return viewScheduleRunById(runId);
  });

  handle('agent:clear-viewing-schedule-run', () => {
    clearViewingScheduleRun();
    return getCurrentState();
  });

  handle('dialog:pick-connected-folders', async (event) => {
    const folders = await pickWorkspaceFoldersDialog(parentFromEvent(event), 'Add Cowork folders');
    if (folders.length === 0) return null;
    return addCoworkFolders(folders);
  });

  handle('dialog:pick-cowork-folder', async (event) => {
    const folders = await pickWorkspaceFoldersDialog(parentFromEvent(event), 'Add Cowork folders');
    if (folders.length === 0) return null;
    return addCoworkFolders(folders);
  });

  handle('agent:remove-cowork-folder', async (_e, folderPath: string) => {
    return removeCoworkFolder(folderPath);
  });

  handle('agent:set-cowork-primary-folder', async (_e, folderPath: string) => {
    return setCoworkPrimaryFolder(folderPath);
  });

  handle('agent:list-folder-files', (_e, rootDir: string, relativePath?: string) => {
    return listFolderFiles(rootDir, relativePath);
  });

  handle('agent:read-workspace-file', (_e, filePath: string) => {
    return readWorkspaceFile(filePath);
  });

  handle('agent:open-path-external', async (_e, fullPath: string) => {
    return shell.openPath(fullPath);
  });

  handle('dialog:pick-code-folder', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select code workspace folder');
    if (!folder) return null;
    return setCodeWorkspace(folder);
  });

  handle('dialog:pick-design-folder', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select design project folder');
    if (!folder) return null;
    return setDesignWorkspace(folder);
  });

  handle('attachments:pick-files', async (event, sessionName: string) => {
    return pickAttachmentFiles(sessionName, parentFromEvent(event));
  });

  handle('attachments:pick-directory', async (event, sessionName: string) => {
    return pickAttachmentDirectory(sessionName, parentFromEvent(event));
  });

  handle(
    'attachments:stage-blobs',
    (_e, sessionName: string, blobs: StagedAttachmentInput[]) => {
      return stageAttachmentBlobs(sessionName, blobs);
    },
  );

  handle('attachments:read-preview', (_e, storedPath: string) => {
    return readAttachmentPreview(storedPath);
  });

  handle('dialog:pick-project', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select project folder');
    if (!folder) return null;
    return pickProjectRoot(folder);
  });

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

  handle('datahub:list-datasets', () => {
    return listDatasets();
  });

  handle('datahub:list-templates', () => {
    return listExtractionTemplates();
  });

  handle(
    'datahub:export-dataset',
    async (_e, datasetId: string, format: import('@flexcrew/core/types/datahub.js').ExportFormat) => {
      const state = getCurrentState();
      const exportDir = state?.projectRoot || process.cwd();
      return exportDatasetToFile(datasetId, format, exportDir);
    },
  );

  handle(
    'datahub:export-comparison',
    async (
      _e,
      options: import('@flexcrew/core/types/datahubComparison.js').ExportComparisonOptions
    ) => {
      const state = getCurrentState();
      const exportDir = options.outputDir || state?.projectRoot || process.cwd();
      return exportComparisonToFile({ ...options, outputDir: exportDir });
    },
  );

  handle('tasks:list', () => listBackgroundTasks());

  handle('tasks:stop', (_e, taskId: string) => {
    stopBackgroundTaskById(taskId);
    return listBackgroundTasks();
  });
}
