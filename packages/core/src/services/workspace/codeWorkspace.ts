/**
 * Desktop Code workspace folder — directory used for Code mode file operations.
 */
import { createDesktopFolderStore } from './desktopFolderStore.js';

const store = createDesktopFolderStore('code_workspace.json');

export const getCodeWorkspaceFolder = store.getFolder;
export const setCodeWorkspaceFolder = store.setFolder;
export const clearCodeWorkspace = store.clear;