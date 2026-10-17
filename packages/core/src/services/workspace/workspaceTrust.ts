import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

const TRUST_FILE = 'trusted-workspaces.json';

const SAFE_HOOK_ENV_KEYS = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'TERM',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TMPDIR',
  'TEMP',
  'TMP',
  'SYSTEMROOT',
  'COMSPEC',
  'PATHEXT',
  'USERPROFILE',
  'XDG_CONFIG_HOME',
  'XDG_CACHE_HOME',
  'XDG_DATA_HOME',
  'NODE_ENV',
] as const;

function canonicalRoot(projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

function trustStorePath(): string {
  return path.join(getFlexCrewHome(), TRUST_FILE);
}

function readTrustedRoots(): Set<string> {
  try {
    const raw = fs.readFileSync(trustStorePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0));
  } catch {
    return new Set();
  }
}

function writeTrustedRoots(roots: Set<string>): void {
  const filePath = trustStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, JSON.stringify([...roots].sort(), null, 2), { encoding: 'utf-8', mode: 0o600 });
}

/**
 * Check whether a workspace has been explicitly trusted by the user to run
 * project-local executable hooks and JavaScript plugins.
 */
export function isWorkspaceTrusted(projectRoot: string): boolean {
  const canonical = canonicalRoot(projectRoot);
  return readTrustedRoots().has(canonical);
}

/** Persist explicit user trust for project-local executable hooks/plugins. */
export function trustWorkspace(projectRoot: string): void {
  const roots = readTrustedRoots();
  roots.add(canonicalRoot(projectRoot));
  writeTrustedRoots(roots);
}

/** Revoke trust for project-local executable hooks/plugins. */
export function untrustWorkspace(projectRoot: string): void {
  const roots = readTrustedRoots();
  if (roots.delete(canonicalRoot(projectRoot))) {
    writeTrustedRoots(roots);
  }
}

/**
 * Build an allowlisted environment for hook execution so host API keys and
 * credentials in `process.env` are never leaked to hook scripts.
 */
export function hookEnvironment(
  envPayload: Record<string, string>,
  projectRoot: string,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of SAFE_HOOK_ENV_KEYS) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return {
    ...env,
    ...envPayload,
    FLEXCREW_PROJECT_ROOT: projectRoot,
  };
}
