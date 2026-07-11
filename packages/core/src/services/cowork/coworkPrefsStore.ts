/**
 * Desktop Cowork UI preferences (permission mode, etc.).
 */
import type { PermissionMode } from '../../types/agent.js';
import { normalizePermissionMode } from '../agent/approvalPolicy.js';
import { desktopStorePath, nowIso, readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

const STORE_FILE = 'cowork_prefs.json';

interface CoworkPrefs {
  permissionMode: PermissionMode;
  updatedAt: string;
}

function emptyPrefs(): CoworkPrefs {
  return { permissionMode: 'ask', updatedAt: nowIso() };
}

function readPrefs(): CoworkPrefs {
  const raw = readJsonFile<Partial<CoworkPrefs>>(desktopStorePath(STORE_FILE), emptyPrefs());
  return {
    permissionMode: normalizePermissionMode(raw.permissionMode),
    updatedAt: raw.updatedAt ?? nowIso(),
  };
}

export function getCoworkPermissionMode(): PermissionMode {
  return readPrefs().permissionMode;
}

export function setCoworkPermissionMode(mode: PermissionMode): void {
  writeJsonFile(desktopStorePath(STORE_FILE), { permissionMode: mode, updatedAt: nowIso() });
}