/**
 * Desktop Cowork workspace folder — single directory used for all Cowork operations.
 * Persisted globally under ~/.agentbuild/desktop/.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getAgentbuildHome } from '../paths/agentbuildPaths.js';

interface CoworkWorkspaceState {
  /** Currently selected Cowork workspace folder (absolute path). */
  folder: string | null;
  /** Additional folders the agent may access alongside the primary workspace. */
  connectedDirs: string[];
  /** Folders the user has granted access to. */
  grantedFolders: string[];
  updatedAt: string;
}

function storePath(): string {
  const dir = path.join(getAgentbuildHome(), 'desktop');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'cowork_workspace.json');
}

function readState(): CoworkWorkspaceState {
  const file = storePath();
  if (!fs.existsSync(file)) {
    return { folder: null, connectedDirs: [], grantedFolders: [], updatedAt: new Date().toISOString() };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<CoworkWorkspaceState>;
    const folder = raw.folder ? path.resolve(raw.folder) : null;
    const connectedDirs = (raw.connectedDirs ?? [])
      .map((f) => path.resolve(f))
      .filter((f) => f !== folder);
    return {
      folder,
      connectedDirs,
      grantedFolders: (raw.grantedFolders ?? []).map((f) => path.resolve(f)),
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    return { folder: null, connectedDirs: [], grantedFolders: [], updatedAt: new Date().toISOString() };
  }
}

function writeState(state: CoworkWorkspaceState): void {
  fs.writeFileSync(storePath(), JSON.stringify(state, null, 2) + '\n', 'utf-8');
}

/**
 * Read the persisted Cowork workspace folder, if any.
 */
export function getCoworkWorkspaceFolder(): string | null {
  return readState().folder;
}

/**
 * Persist the Cowork workspace folder selection.
 */
export function setCoworkWorkspaceFolder(folder: string): void {
  setCoworkWorkspaceFolders(folder, readState().connectedDirs);
}

/**
 * Persist primary Cowork workspace and optional additional connected folders.
 */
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
    updatedAt: new Date().toISOString(),
  });
}

/** Additional Cowork folders beyond the primary workspace. */
export function getCoworkConnectedDirs(): string[] {
  return readState().connectedDirs;
}

/** All Cowork folders (primary first, then connected). */
export function getCoworkWorkspaceFolders(): string[] {
  const state = readState();
  if (!state.folder) return [];
  return [state.folder, ...state.connectedDirs];
}

/** Clear primary and connected Cowork folders (e.g. new task). Grants are preserved. */
export function clearCoworkWorkspace(): void {
  const state = readState();
  writeState({
    folder: null,
    connectedDirs: [],
    grantedFolders: state.grantedFolders,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Whether the user has previously granted access to this folder for Cowork.
 */
export function isCoworkFolderGranted(folder: string): boolean {
  const resolved = path.resolve(folder);
  return readState().grantedFolders.includes(resolved);
}

/**
 * Record that the user granted access to a Cowork workspace folder.
 *
 * @param folder Absolute folder path
 * @param persist Whether to remember this grant for future sessions
 */
export function grantCoworkFolderAccess(folder: string, persist: boolean): void {
  const resolved = path.resolve(folder);
  const state = readState();
  const granted = persist
    ? [...new Set([...state.grantedFolders, resolved])]
    : state.grantedFolders;
  writeState({
    ...state,
    grantedFolders: granted,
    updatedAt: new Date().toISOString(),
  });
}