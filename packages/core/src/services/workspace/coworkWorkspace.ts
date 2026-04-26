/**
 * Desktop Cowork workspace folder — primary + connected folders for Cowork operations.
 */
import * as path from 'path';
import { desktopStorePath, nowIso, readJsonFile, writeJsonFile } from './jsonFileStore.js';

const STORE_FILE = 'cowork_workspace.json';

interface CoworkWorkspaceState {
  folder: string | null;
  connectedDirs: string[];
  grantedFolders: string[];
  updatedAt: string;
}

function filePath(): string {
  return desktopStorePath(STORE_FILE);
}

function emptyState(): CoworkWorkspaceState {
  return { folder: null, connectedDirs: [], grantedFolders: [], updatedAt: nowIso() };
}

function readState(): CoworkWorkspaceState {
  const raw = readJsonFile<Partial<CoworkWorkspaceState>>(filePath(), emptyState());
  const folder = raw.folder ? path.resolve(raw.folder) : null;
  const connectedDirs = (raw.connectedDirs ?? [])
    .map((f) => path.resolve(f))
    .filter((f) => f !== folder);
  return {
    folder,
    connectedDirs,
    grantedFolders: (raw.grantedFolders ?? []).map((f) => path.resolve(f)),
    updatedAt: raw.updatedAt ?? nowIso(),
  };
}

function writeState(state: CoworkWorkspaceState): void {
  writeJsonFile(filePath(), state);
}

export function getCoworkWorkspaceFolder(): string | null {
  return readState().folder;
}

export function setCoworkWorkspaceFolder(folder: string): void {
  setCoworkWorkspaceFolders(folder, readState().connectedDirs);
}

export function setCoworkWorkspaceFolders(folder: string, connectedDirs: string[] = []): void {
  const resolved = path.resolve(folder);
  const extra = connectedDirs
    .map((f) => path.resolve(f))
    .filter((f) => f !== resolved);
  const state = readState();
  writeState({
    ...state,
    folder: resolved,
    connectedDirs: [...new Set(extra)],
    updatedAt: nowIso(),
  });
}

export function getCoworkConnectedDirs(): string[] {
  return readState().connectedDirs;
}

export function getCoworkWorkspaceFolders(): string[] {
  const state = readState();
  if (!state.folder) return [];
  return [state.folder, ...state.connectedDirs];
}

export function clearCoworkWorkspace(): void {
  const state = readState();
  writeState({
    folder: null,
    connectedDirs: [],
    grantedFolders: state.grantedFolders,
    updatedAt: nowIso(),
  });
}

export function isCoworkFolderGranted(folder: string): boolean {
  const resolved = path.resolve(folder);
  return readState().grantedFolders.includes(resolved);
}

export function grantCoworkFolderAccess(folder: string, persist: boolean): void {
  const resolved = path.resolve(folder);
  const state = readState();
  const granted = persist
    ? [...new Set([...state.grantedFolders, resolved])]
    : state.grantedFolders;
  writeState({
    ...state,
    grantedFolders: granted,
    updatedAt: nowIso(),
  });
}