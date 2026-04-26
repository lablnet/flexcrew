import { ipcMain, dialog } from 'electron';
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
  stageAttachmentBlobs,
  readAttachmentPreview,
} from './attachmentHandlers.js';
import type { StagedAttachmentInput } from '@agentbuild/core/types/attachment.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../shared/types/workspace.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';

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

  ipcMain.handle('dialog:pick-connected-folders', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'multiSelections'],
      title: 'Add Cowork folders',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return addCoworkFolders(result.filePaths);
  });

  ipcMain.handle('dialog:pick-cowork-folder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'multiSelections'],
      title: 'Add Cowork folders',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return addCoworkFolders(result.filePaths);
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

  ipcMain.handle('dialog:pick-code-folder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Select code workspace folder',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return setCodeWorkspace(result.filePaths[0]!);
  });

  ipcMain.handle('attachments:pick-files', async (_e, sessionName: string) => {
    return pickAttachmentFiles(sessionName);
  });

  ipcMain.handle('attachments:pick-directory', async (_e, sessionName: string) => {
    return pickAttachmentDirectory(sessionName);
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

  ipcMain.handle('dialog:pick-project', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Select project folder',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const folder = result.filePaths[0];
    return pickProjectRoot(folder);
  });
}