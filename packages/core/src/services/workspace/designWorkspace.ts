/**
 * Desktop Design workspace folder — directory for design project files and exports.
 */
import { createDesktopFolderStore } from './desktopFolderStore.js';

const store = createDesktopFolderStore('design_workspace.json');

export const getDesignWorkspaceFolder = store.getFolder;
export const setDesignWorkspaceFolder = store.setFolder;
export const clearDesignWorkspace = store.clear;