/**
 * Desktop Design workspace folder — directory for design project files and exports.
 * Persisted globally under ~/.agentbuild/desktop/.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getAgentbuildHome } from '../paths/agentbuildPaths.js';

interface DesignWorkspaceState {
  folder: string | null;
  updatedAt: string;
}

function storePath(): string {
  const dir = path.join(getAgentbuildHome(), 'desktop');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'design_workspace.json');
}

function readState(): DesignWorkspaceState {
  const file = storePath();
  if (!fs.existsSync(file)) {
    return { folder: null, updatedAt: new Date().toISOString() };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<DesignWorkspaceState>;
    return {
      folder: raw.folder ? path.resolve(raw.folder) : null,
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    return { folder: null, updatedAt: new Date().toISOString() };
  }
}

function writeState(state: DesignWorkspaceState): void {
  fs.writeFileSync(storePath(), JSON.stringify(state, null, 2) + '\n', 'utf-8');
}

export function getDesignWorkspaceFolder(): string | null {
  return readState().folder;
}

export function setDesignWorkspaceFolder(folder: string): void {
  const resolved = path.resolve(folder);
  writeState({ folder: resolved, updatedAt: new Date().toISOString() });
}

export function clearDesignWorkspace(): void {
  writeState({ folder: null, updatedAt: new Date().toISOString() });
}