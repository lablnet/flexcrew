import { ipcMain } from 'electron';
import {
  initAgent,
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
} from './agentHost.js';
import {
  pickAttachmentFiles,
  pickAttachmentDirectory,
  pickWorkspaceFolderDialog,
  pickWorkspaceFoldersDialog,
  stageAttachmentBlobs,
  readAttachmentPreview,
} from './attachmentHandlers.js';
import type { StagedAttachmentInput } from '@agentbuild/core/types/attachment.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../shared/types/workspace.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { DesignExportFormat } from '@agentbuild/core/types/design.js';
import { exportDesignToFile, getDesignDocument, patchDesignDocument } from './designHandlers.js';
import { parentFromEvent } from './dialogUtils.js';
import { listBackgroundTasks, stopBackgroundTaskById } from '@agentbuild/core/tools/task/taskManager.js';

export function registerIpcHandlers(): void {
  ipcMain.handle('agent:init', async (_e, projectRoot?: string) => {
    return initAgent(projectRoot);
  });

  ipcMain.handle('agent:list-sessions', () => listSessions());

  ipcMain.handle('agent:switch-session', async (_e, name: string) => {
    return switchSession(name);
  });

  ipcMain.handle('agent:new-session', async (_e, mode?: AgentMode) => {
    return createSession(mode);
  });

  ipcMain.handle(
    'agent:send-message',
    async (
      _e,
      text: string,
      attachmentInputs?: StagedAttachmentInput[],
      existingAttachments?: import('@agentbuild/core/types/attachment.js').MessageAttachment[],
    ) => {
      await sendMessage(text, attachmentInputs, existingAttachments);
      return getCurrentState();
    },
  );

  ipcMain.handle('agent:interrupt', () => {
    interruptAgent();
    return getCurrentState();
  });

  ipcMain.handle('agent:approve', (_e, id: string, choice: 'once' | 'always' | 'deny') => {
    resolveApproval(id, choice);
  });

  ipcMain.handle('agent:qa-submit', (_e, id: string, answers: Record<string, string>) => {
    resolveQA(id, answers);
  });

  ipcMain.handle('agent:qa-cancel', (_e, id: string) => {
    cancelQA(id);
  });

  ipcMain.handle('agent:get-state', () => getCurrentState());

  ipcMain.handle('agent:list-commands', () => listSlashCommands());

  ipcMain.handle('agent:set-mode', async (_e, mode: AgentMode) => {
    return setAgentMode(mode);
  });

  ipcMain.handle('agent:add-connected-folders', async (_e, folders: string[]) => {
    return addConnectedFolders(folders);
  });

  ipcMain.handle('agent:set-cowork-workspace', async (_e, folder: string) => {
    return setCoworkWorkspace(folder);
  });

  ipcMain.handle('agent:set-code-workspace', async (_e, folder: string) => {
    return setCodeWorkspace(folder);
  });

  ipcMain.handle('agent:set-design-workspace', async (_e, folder: string) => {
    return setDesignWorkspace(folder);
  });

  ipcMain.handle('agent:apply-workspace-folder', async (_e, mode: AgentMode, folder: string) => {
    return applyWorkspaceFolder(mode, folder);
  });

  ipcMain.handle('agent:select-cowork-project', async (_e, id: string) => {
    return selectCoworkProject(id);
  });

  ipcMain.handle('agent:create-cowork-project', async (_e, name?: string, options?: {
    description?: string;
    instructions?: string;
    workDir?: string;
    source?: 'scratch' | 'import' | 'existing';
  }) => {
    return createCoworkProject(name ?? '', options);
  });

  ipcMain.handle('agent:update-cowork-project', async (_e, project: CoworkProject) => {
    return updateCoworkProject(project);
  });

  ipcMain.handle('agent:delete-cowork-project', async (_e, id: string) => {
    return deleteCoworkProjectById(id);
  });

  ipcMain.handle('agent:import-cowork-from-chat', async (_e, sessionName?: string) => {
    return importCoworkFromChat(sessionName);
  });

  ipcMain.handle('agent:set-permission-mode', async (_e, mode: PermissionMode) => {
    return setPermissionMode(mode);
  });

  ipcMain.handle('agent:save-schedule', async (_e, input: ScheduleInput) => {
    return saveScheduledTask(input);
  });

  ipcMain.handle('agent:delete-schedule', async (_e, id: string) => {
    return removeScheduledTask(id);
  });

  ipcMain.handle('agent:run-schedule', async (_e, id: string) => {
    return runScheduleById(id);
  });

  ipcMain.handle('agent:get-schedule-runs', (_e, scheduleId: string) => {
    return getScheduleRuns(scheduleId);
  });

  ipcMain.handle('agent:view-schedule-run', async (_e, runId: string) => {
    return viewScheduleRunById(runId);
  });

  ipcMain.handle('agent:clear-viewing-schedule-run', () => {
    clearViewingScheduleRun();
    return getCurrentState();
  });

  ipcMain.handle('dialog:pick-connected-folders', async (event) => {
    const folders = await pickWorkspaceFoldersDialog(parentFromEvent(event), 'Add Cowork folders');
    if (folders.length === 0) return null;
    return addCoworkFolders(folders);
  });

  ipcMain.handle('dialog:pick-cowork-folder', async (event) => {
    const folders = await pickWorkspaceFoldersDialog(parentFromEvent(event), 'Add Cowork folders');
    if (folders.length === 0) return null;
    return addCoworkFolders(folders);
  });

  ipcMain.handle('agent:remove-cowork-folder', async (_e, folderPath: string) => {
    return removeCoworkFolder(folderPath);
  });

  ipcMain.handle('agent:set-cowork-primary-folder', async (_e, folderPath: string) => {
    return setCoworkPrimaryFolder(folderPath);
  });

  ipcMain.handle('agent:list-folder-files', (_e, rootDir: string, relativePath?: string) => {
    return listFolderFiles(rootDir, relativePath);
  });

  ipcMain.handle('dialog:pick-code-folder', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select code workspace folder');
    if (!folder) return null;
    return setCodeWorkspace(folder);
  });

  ipcMain.handle('dialog:pick-design-folder', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select design project folder');
    if (!folder) return null;
    return setDesignWorkspace(folder);
  });

  ipcMain.handle('attachments:pick-files', async (event, sessionName: string) => {
    return pickAttachmentFiles(sessionName, parentFromEvent(event));
  });

  ipcMain.handle('attachments:pick-directory', async (event, sessionName: string) => {
    return pickAttachmentDirectory(sessionName, parentFromEvent(event));
  });

  ipcMain.handle(
    'attachments:stage-blobs',
    (_e, sessionName: string, blobs: StagedAttachmentInput[]) => {
      return stageAttachmentBlobs(sessionName, blobs);
    },
  );

  ipcMain.handle('attachments:read-preview', (_e, storedPath: string) => {
    return readAttachmentPreview(storedPath);
  });

  ipcMain.handle('dialog:pick-project', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select project folder');
    if (!folder) return null;
    return pickProjectRoot(folder);
  });

  ipcMain.handle('design:get-document', () => {
    const state = getCurrentState();
    if (!state) return null;
    return getDesignDocument(state.sessionName);
  });

  ipcMain.handle('design:export', async (_e, format: DesignExportFormat) => {
    const state = getCurrentState();
    if (!state) return null;
    return exportDesignToFile(state.sessionName, format);
  });

  ipcMain.handle('design:patch-canvas', (_e, patch: import('@agentbuild/core/types/design.js').DesignCanvasPatch) => {
    const state = getCurrentState();
    if (!state) return null;
    return patchDesignDocument(state.sessionName, patch);
  });

  ipcMain.handle('tasks:list', () => listBackgroundTasks());

  ipcMain.handle('tasks:stop', (_e, taskId: string) => {
    stopBackgroundTaskById(taskId);
    return listBackgroundTasks();
  });
}