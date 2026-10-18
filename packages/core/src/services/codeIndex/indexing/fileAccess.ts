import { createHash } from 'node:crypto';
import type { Workspace } from '../../../workspace/Workspace.js';
import { isProtectedSkillPath } from '../../skills/SkillProtection.js';
import type { CodeIndexPolicy } from '../discovery/indexPolicy.js';
import type { FileStamp } from '../types.js';
import { normalizeChangedPath } from './changes.js';
import { statUnchanged } from './fileStamp.js';

export const MAX_FILE_BYTES = 1_000_000;

export const sourceHash = (source: string): string => createHash('sha256').update(source).digest('hex');

/** Normalize a workspace-relative path and reject absolute or parent-escaping paths. */
export function cleanRelativePath(ws: Workspace, path: string): string | undefined {
  const clean = normalizeChangedPath(ws.path.normalize(path));
  return ws.path.isAbsolute(clean) || clean === '..' || clean.startsWith('../') ? undefined : clean;
}

/**
 * Read a workspace-relative file safely: enforces policy, protected-skill exclusion, and
 * `MAX_FILE_BYTES` before delegating to `ws.readFile(path)` (preserving workspace read accounting
 * and path containment checks).
 */
export function readBoundedSource(ws: Workspace, path: string, policy: CodeIndexPolicy): string | undefined {
  if (!policy.allows(path)) return undefined;
  const resolved = ws.resolve(path);
  if (isProtectedSkillPath(resolved)) return undefined;
  try {
    const stat = ws.io.detailsSync(resolved);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return undefined;
  } catch {
    return undefined;
  }
  const source = ws.readFile(path);
  return source.startsWith('[ERROR]') ? undefined : source;
}

/** The file's source if it is still allowed, within size limits, and matches the indexed hash. */
export function readCurrentSource(ws: Workspace, stamp: FileStamp, policy: CodeIndexPolicy): string | undefined {
  const source = readBoundedSource(ws, stamp.path, policy);
  return source !== undefined && sourceHash(source) === stamp.hash ? source : undefined;
}

/** Whether the file on disk is still the exact one the index read. A matching stat spares the read. */
export function isFileCurrent(ws: Workspace, stamp: FileStamp | undefined, policy: CodeIndexPolicy): boolean {
  if (!stamp || !policy.allows(stamp.path)) return false;
  const resolved = ws.resolve(stamp.path);
  if (isProtectedSkillPath(resolved)) return false;
  try {
    const stat = ws.io.detailsSync(resolved);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return false;
    if (statUnchanged(stamp, stat)) return true;
  } catch {
    return false;
  }
  return readCurrentSource(ws, stamp, policy) !== undefined;
}
