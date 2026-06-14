/**
 * Desktop Diagram workspace folder — directory for project inspection and diagram exports.
 */
import { createDesktopFolderStore } from './desktopFolderStore.js';

const store = createDesktopFolderStore('diagram_workspace.json');

export const getDiagramWorkspaceFolder = store.getFolder;
export const setDiagramWorkspaceFolder = store.setFolder;
export const clearDiagramWorkspace = store.clear;
