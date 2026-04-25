/**
 * Desktop Cowork UI preferences (permission mode, etc.).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { PermissionMode } from '../types/agent.js';
import { getAgentbuildHome } from '../paths/agentbuildPaths.js';

interface CoworkPrefs {
  permissionMode: PermissionMode;
  updatedAt: string;
}

function prefsPath(): string {
  const dir = path.join(getAgentbuildHome(), 'desktop');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'cowork_prefs.json');
}

function readPrefs(): CoworkPrefs {
  const file = prefsPath();
  if (!fs.existsSync(file)) {
    return { permissionMode: 'ask', updatedAt: new Date().toISOString() };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<CoworkPrefs>;
    return {
      permissionMode: raw.permissionMode === 'act' ? 'act' : 'ask',
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    return { permissionMode: 'ask', updatedAt: new Date().toISOString() };
  }
}

export function getCoworkPermissionMode(): PermissionMode {
  return readPrefs().permissionMode;
}

export function setCoworkPermissionMode(mode: PermissionMode): void {
  writePrefs({ permissionMode: mode, updatedAt: new Date().toISOString() });
}

function writePrefs(prefs: CoworkPrefs): void {
  fs.writeFileSync(prefsPath(), JSON.stringify(prefs, null, 2) + '\n', 'utf-8');
}