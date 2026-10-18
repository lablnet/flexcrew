import { artifactPreviewData } from '../artifacts/artifactPreview.js';
import { registerCodeIndexIpcHandlers } from '../codeIndex/codeIndexIpc.js';
import { shell, type IpcMainInvokeEvent } from 'electron';
import { isLaunchableFile } from '../safeExternal.js';
import { parentFromEvent } from '../dialogUtils.js';
import {
  pickWorkspaceFolderDialog,
  pickWorkspaceFoldersDialog,
} from '../attachmentHandlers.js';
import {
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
  setDiagramWorkspace,
  applyWorkspaceFolder,
  listFolderFiles,
  readWorkspaceFile,
  resolveViewablePath,
  openEditableFile,
  saveEditableFile,
} from '../agentHost.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';

export function registerWorkspaceIpcHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  // Folder pickers & assignments
  registerCodeIndexIpcHandlers(handle);
  handle('dialog:pick-project', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select project folder');
    if (!folder) return null;
    return pickProjectRoot(folder);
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

  handle('dialog:pick-diagram-folder', async (event) => {
    const folder = await pickWorkspaceFolderDialog(parentFromEvent(event), 'Select workspace folder for diagrams');
    if (!folder) return null;
    return setDiagramWorkspace(folder);
  });

  const requireFolderPath = (folder: unknown): string => {
    if (typeof folder !== 'string' || !folder.trim() || folder.length > 4096 || folder.includes('\0')) {
      throw new Error('Invalid workspace folder path.');
    }
    return folder;
  };

  // Workspace configuration
  handle('agent:add-connected-folders', async (_e, folders: unknown) => {
    if (!Array.isArray(folders) || folders.length > 50) throw new Error('Invalid connected folders list.');
    return addConnectedFolders(folders.map(requireFolderPath));
  });

  handle('agent:set-cowork-workspace', async (_e, folder: unknown) => {
    return setCoworkWorkspace(requireFolderPath(folder));
  });

  handle('agent:set-code-workspace', async (_e, folder: unknown) => {
    return setCodeWorkspace(requireFolderPath(folder));
  });

  handle('agent:set-design-workspace', async (_e, folder: unknown) => {
    return setDesignWorkspace(requireFolderPath(folder));
  });

  handle('agent:set-diagram-workspace', async (_e, folder: unknown) => {
    return setDiagramWorkspace(requireFolderPath(folder));
  });

  handle('agent:apply-workspace-folder', async (_e, mode: unknown, folder: unknown) => {
    if (typeof mode !== 'string' || !mode) throw new Error('Invalid workspace mode.');
    return applyWorkspaceFolder(mode as AgentMode, requireFolderPath(folder));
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

  handle('agent:read-workspace-file', (_e, filePath: string, metadataOnly = false) => {
    return readWorkspaceFile(filePath, metadataOnly === true);
  });

  // Editable file pane. Both routes validate the path, scope and revision in the host.
  handle('files:open', (_e, filePath: unknown) => openEditableFile(filePath));
  handle('files:write', (_e, request: unknown) => saveEditableFile(request));

  handle('agent:artifact-preview', async (_e, filePath: string) => {
    const file = await readWorkspaceFile(filePath, true);
    return artifactPreviewData(file.fullPath);
  });

  // Both hand a path to the operating system, so it must be a file or folder inside a folder the app is showing.
  handle('agent:open-path-external', async (_e, fullPath: unknown) => {
    const resolved = resolveViewablePath(fullPath);
    // A program, script or installer is shown in its folder, never started from here.
    if (isLaunchableFile(resolved)) { shell.showItemInFolder(resolved); return ''; }
    return shell.openPath(resolved);
  });

  handle('agent:show-item-in-folder', async (_e, fullPath: unknown) => {
    shell.showItemInFolder(resolveViewablePath(fullPath));
    return true;
  });

  // Cowork project operations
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
}
