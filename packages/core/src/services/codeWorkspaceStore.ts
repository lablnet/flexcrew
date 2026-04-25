/**
 * Desktop Code workspace folder — directory used for Code mode file operations.
 * Persisted globally under ~/.agentbuild/desktop/.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getAgentbuildHome } from '../paths/agentbuildPaths.js';

interface CodeWorkspaceState {
  folder: string | null;
  updatedAt: string;
}

function storePath(): string {
  const dir = path.join(getAgentbuildHome(), 'desktop');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'code_workspace.json');
}

function readState(): CodeWorkspaceState {
  const file = storePath();
  if (!fs.existsSync(file)) {
    return { folder: null, updatedAt: new Date().toISOString() };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<CodeWorkspaceState>;
    return {
      folder: raw.folder ? path.resolve(raw.folder) : null,
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    return { folder: null, updatedAt: new Date().toISOString() };
  }
}

function writeState(state: CodeWorkspaceState): void {
  fs.writeFileSync(storePath(), JSON.stringify(state, null, 2) + '\n', 'utf-8');
}

export function getCodeWorkspaceFolder(): string | null {
  return readState().folder;
}

export function setCodeWorkspaceFolder(folder: string): void {
  const resolved = path.resolve(folder);
  writeState({ folder: resolved, updatedAt: new Date().toISOString() });
}

export function clearCodeWorkspace(): void {
  writeState({ folder: null, updatedAt: new Date().toISOString() });
}