/**
 * Editing a workspace file from a host's file pane. Pure rules plus the disk operations; a host
 * supplies the workspace roots and its ignore check and adds its own transport (IPC, HTTP).
 *
 * Every save names the revision it was based on. If the file changed on disk since, nothing is
 * written and the caller gets the current contents, so an edit can never silently overwrite a
 * change made by the agent, another tool or another editor.
 */
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** Largest file the pane will open for editing; larger files stay view-only. */
export const MAX_EDITABLE_BYTES = 2 * 1024 * 1024;

/** What a save must be based on: the file's modification time and a hash of its bytes. */
export interface FileRevision {
  mtimeMs: number;
  hash: string;
}

export interface EditableFileScope {
  /** Folders the chat may edit in. Symlinks are resolved before the check. */
  roots: readonly string[];
  /** Paths that may not even be opened (private skill folders): returns the reason. */
  isBlocked?: (absolutePath: string) => string | undefined;
  /** Paths the project ignores (`.gitignore`): they open view-only and are never written. */
  isIgnored?: (absolutePath: string) => boolean;
}

export interface OpenedFile {
  fullPath: string;
  content: string;
  revision: FileRevision;
  /** Why the file is view-only, when it is. */
  readOnlyReason?: string;
}

export type SaveResult =
  | { status: 'saved'; revision: FileRevision }
  /** The file changed on disk; nothing was written. `current` is what is there now (null: deleted). */
  | { status: 'conflict'; current: { content: string; revision: FileRevision } | null };

export function fileRevision(bytes: Buffer, mtimeMs: number): FileRevision {
  return { mtimeMs, hash: createHash('sha256').update(bytes).digest('hex') };
}

/** Whether `value` has the shape of a revision (renderer input is validated before use). */
export function isFileRevision(value: unknown): value is FileRevision {
  const revision = value as Partial<FileRevision> | null;
  return (
    !!revision && typeof revision === 'object' &&
    typeof revision.mtimeMs === 'number' && Number.isFinite(revision.mtimeMs) &&
    typeof revision.hash === 'string' && /^[0-9a-f]{64}$/.test(revision.hash)
  );
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function realRoots(roots: readonly string[]): string[] {
  const resolved: string[] = [];
  for (const root of roots) {
    try {
      const real = fs.realpathSync(root);
      // A filesystem root as a workspace would make every file on the computer editable.
      if (real !== path.parse(real).root && fs.statSync(real).isDirectory()) resolved.push(real);
    } catch {
      // A root that no longer exists grants nothing.
    }
  }
  return resolved;
}

/** FlexCrew's own settings folders are shown but never edited from the file pane. */
function isSettingsPath(root: string, file: string): boolean {
  return path.relative(root, file).split(path.sep).includes('.flexcrew');
}

interface Located {
  fullPath: string;
  root: string;
}

/**
 * The real path of an existing file inside the scope. Throws when it is missing, outside every
 * root after symlinks, a directory, or blocked by the host.
 */
export function locateWorkspaceFile(scope: EditableFileScope, filePath: unknown): Located {
  if (typeof filePath !== 'string' || !filePath || filePath.length > 4096 || filePath.includes('\0')) {
    throw new Error('Enter a valid workspace file path.');
  }
  const roots = realRoots(scope.roots);
  const candidates = path.isAbsolute(filePath) ? [filePath] : roots.map(root => path.resolve(root, filePath));
  for (const candidate of candidates) {
    let real: string;
    try {
      real = fs.realpathSync(candidate);
    } catch {
      continue;
    }
    const root = roots.find(entry => isInside(entry, real));
    if (!root) continue;
    const blocked = scope.isBlocked?.(real);
    if (blocked) throw new Error(blocked);
    if (!fs.statSync(real).isFile()) throw new Error('Only files can be opened here.');
    return { fullPath: real, root };
  }
  throw new Error('The file is missing or outside this chat\'s folders.');
}

function readOnlyReason(scope: EditableFileScope, located: Located, bytes: Buffer): string | undefined {
  if (scope.isIgnored?.(located.fullPath)) return 'This file is ignored by the project, so it is view-only here.';
  if (isSettingsPath(located.root, located.fullPath)) return 'FlexCrew settings files are view-only here. Change them in Settings.';
  if (bytes.length > MAX_EDITABLE_BYTES) return 'This file is too large to edit here.';
  if (bytes.includes(0)) return 'This is not a text file.';
  try {
    fs.accessSync(located.fullPath, fs.constants.W_OK);
  } catch {
    return 'This file is read-only on disk.';
  }
  return undefined;
}

/** Open a file for the pane: contents, the revision a later save must name, and whether it may be edited. */
export function openWorkspaceFile(scope: EditableFileScope, filePath: unknown, maxViewBytes = 5 * 1024 * 1024): OpenedFile {
  const located = locateWorkspaceFile(scope, filePath);
  const stat = fs.statSync(located.fullPath);
  if (stat.size > maxViewBytes) throw new Error('This file is too large to open here.');
  const bytes = fs.readFileSync(located.fullPath);
  return {
    fullPath: located.fullPath,
    content: bytes.toString('utf8'),
    revision: fileRevision(bytes, stat.mtimeMs),
    readOnlyReason: readOnlyReason(scope, located, bytes),
  };
}

export interface SaveRequest {
  filePath: unknown;
  content: unknown;
  /** Revision the edit started from. */
  baseRevision: unknown;
  /** The user chose to keep their text over what is on disk now. */
  override?: boolean;
  /** Called with the contents being replaced, just before the write (edit snapshots for /rewind). */
  beforeWrite?: (fullPath: string, previous: string) => void;
}

/**
 * Save an edit. Refused (as `conflict`) when the file no longer matches `baseRevision`, unless
 * `override` is set. The write is atomic: a temporary file in the same folder, then a rename.
 */
export function saveWorkspaceFile(scope: EditableFileScope, request: SaveRequest): SaveResult {
  if (typeof request.content !== 'string') throw new Error('Invalid file contents.');
  if (Buffer.byteLength(request.content, 'utf8') > MAX_EDITABLE_BYTES) throw new Error('This file is too large to save here.');
  if (request.content.includes('\0')) throw new Error('Text files cannot contain null characters.');
  if (!isFileRevision(request.baseRevision)) throw new Error('Invalid file revision.');

  let located: Located;
  try {
    located = locateWorkspaceFile(scope, request.filePath);
  } catch (error) {
    // Deleted or moved while it was open: a conflict the user resolves, not a silent re-create.
    if (typeof request.filePath === 'string' && isMissingInsideScope(scope, request.filePath)) return { status: 'conflict', current: null };
    throw error;
  }
  const stat = fs.statSync(located.fullPath);
  const bytes = fs.readFileSync(located.fullPath);
  const reason = readOnlyReason(scope, located, bytes);
  if (reason) throw new Error(reason);

  const current = fileRevision(bytes, stat.mtimeMs);
  // The hash decides: a touched file with the same bytes is not a conflict.
  if (current.hash !== request.baseRevision.hash && request.override !== true) {
    return { status: 'conflict', current: { content: bytes.toString('utf8'), revision: current } };
  }

  const next = Buffer.from(request.content, 'utf8');
  if (next.equals(bytes)) return { status: 'saved', revision: current };

  request.beforeWrite?.(located.fullPath, bytes.toString('utf8'));
  const temporary = path.join(path.dirname(located.fullPath), `.${path.basename(located.fullPath)}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    // Same permissions as the file being replaced (an executable script stays executable).
    fs.writeFileSync(temporary, next, { mode: stat.mode & 0o777, flag: 'wx' });
    fs.renameSync(temporary, located.fullPath);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
  return { status: 'saved', revision: fileRevision(next, fs.statSync(located.fullPath).mtimeMs) };
}

/** Whether `filePath` names a now-missing file whose folder is still inside the scope. */
function isMissingInsideScope(scope: EditableFileScope, filePath: string): boolean {
  if (!path.isAbsolute(filePath) || fs.existsSync(filePath)) return false;
  try {
    const parent = fs.realpathSync(path.dirname(filePath));
    return realRoots(scope.roots).some(root => isInside(root, parent));
  } catch {
    return false;
  }
}
