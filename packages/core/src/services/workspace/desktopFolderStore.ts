/**
 * Factory for simple desktop workspace folder stores (Code, Design, etc.).
 */
import * as path from 'path';
import { desktopStorePath, nowIso, readJsonFile, writeJsonFile } from './jsonFileStore.js';

interface FolderState {
  folder: string | null;
  updatedAt: string;
}

export interface DesktopFolderStore {
  getFolder(): string | null;
  setFolder(folder: string): void;
  clear(): void;
}

export function createDesktopFolderStore(filename: string): DesktopFolderStore {
  const filePath = () => desktopStorePath(filename);
  const empty = (): FolderState => ({ folder: null, updatedAt: nowIso() });

  const readState = (): FolderState => {
    const raw = readJsonFile<Partial<FolderState>>(filePath(), empty());
    return {
      folder: raw.folder ? path.resolve(raw.folder) : null,
      updatedAt: raw.updatedAt ?? nowIso(),
    };
  };

  const writeState = (state: FolderState): void => {
    writeJsonFile(filePath(), state);
  };

  return {
    getFolder: () => readState().folder,
    setFolder: (folder: string) => {
      writeState({ folder: path.resolve(folder), updatedAt: nowIso() });
    },
    clear: () => writeState(empty()),
  };
}