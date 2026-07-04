import { createHash } from 'node:crypto';
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';
import type { Sandbox, SandboxResult } from '../../../core/ports/sandbox.js';
import type { WorkspaceFileInfo, WorkspaceFs } from '../../../core/ports/workspaceFs.js';
import { ConcurrencyLimiter } from '../../../core/utils/concurrencyLimiter.js';
import { safeRelativePath } from '../../../core/utils/paths.js';
import {
  createWorkspace, deleteWorkspace, getWorkspace, listWorkspaces, renameWorkspace, type Workspace,
} from '../model/workspaceModel.js';

export interface WorkspaceLimits {
  maxFileBytes: number;
  maxFiles: number;
  /** Simultaneous sandbox runs allowed per user. */
  maxConcurrentExec: number;
}

export interface ExecOutcome extends SandboxResult {
  changed: string[];
  removed: string[];
}

/**
 * Workspace metadata (Postgres) plus file contents (object storage). Every method takes the caller's
 * user id and resolves the workspace through it, so ids from other users are indistinguishable from missing ones.
 */
export class WorkspaceService {
  private readonly execLimiter: ConcurrencyLimiter;

  constructor(
    private readonly db: Database,
    private readonly fs: WorkspaceFs,
    private readonly sandbox: Sandbox,
    private readonly limits: WorkspaceLimits,
  ) {
    this.execLimiter = new ConcurrencyLimiter(limits.maxConcurrentExec, 'Too many commands running. Wait for one to finish.');
  }

  list(userId: string): Promise<Workspace[]> { return listWorkspaces(this.db, userId); }

  create(userId: string, name: string): Promise<Workspace> { return createWorkspace(this.db, userId, name); }

  async rename(userId: string, id: string, name: string): Promise<Workspace> {
    const workspace = await renameWorkspace(this.db, userId, id, name);
    if (!workspace) throw ApiError.notFound('Workspace not found');
    return workspace;
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.require(userId, id);
    await this.fs.removeAll(this.key(userId, id));
    await deleteWorkspace(this.db, userId, id);
  }

  /** Throws 404 unless the workspace exists and belongs to the user. */
  async require(userId: string, id: string): Promise<Workspace> {
    const workspace = await getWorkspace(this.db, userId, id);
    if (!workspace) throw ApiError.notFound('Workspace not found');
    return workspace;
  }

  async listFiles(userId: string, id: string): Promise<{ files: WorkspaceFileInfo[]; usedBytes: number; quotaBytes: number }> {
    const workspace = await this.require(userId, id);
    const files = await this.fs.list(this.key(userId, id));
    return { files, usedBytes: files.reduce((sum, file) => sum + file.size, 0), quotaBytes: workspace.quotaBytes };
  }

  async readFile(userId: string, id: string, rawPath: string): Promise<{ path: string; content: string; size: number }> {
    await this.require(userId, id);
    const path = safeRelativePath(rawPath);
    const data = await this.fs.read(this.key(userId, id), path);
    if (!data) throw ApiError.notFound('File not found');
    return { path, content: data.toString('utf8'), size: data.length };
  }

  async writeFile(userId: string, id: string, rawPath: string, content: string): Promise<{ path: string; size: number }> {
    const workspace = await this.require(userId, id);
    const path = safeRelativePath(rawPath);
    const data = Buffer.from(content, 'utf8');
    if (data.length > this.limits.maxFileBytes) throw new ApiError('File is too large', 413, 'file_too_large');

    const existing = await this.fs.list(this.key(userId, id));
    const previous = existing.find((file) => file.path === path);
    if (!previous && existing.length >= this.limits.maxFiles) throw new ApiError('Workspace file limit reached', 413, 'too_many_files');
    const used = existing.reduce((sum, file) => sum + file.size, 0) - (previous?.size ?? 0);
    if (used + data.length > workspace.quotaBytes) throw new ApiError('Workspace storage quota exceeded', 413, 'quota_exceeded');

    await this.fs.write(this.key(userId, id), path, data);
    return { path, size: data.length };
  }

  async deleteFile(userId: string, id: string, rawPath: string): Promise<void> {
    await this.require(userId, id);
    await this.fs.remove(this.key(userId, id), safeRelativePath(rawPath));
  }

  /**
   * Runs a command against a copy of the workspace inside the sandbox, then saves what the command
   * created, changed or deleted back to storage. The copy lives in a private temp directory that is always removed.
   */
  exec(userId: string, id: string, command: string): Promise<ExecOutcome> {
    return this.execLimiter.run(userId, () => this.execUnlimited(userId, id, command));
  }

  private async execUnlimited(userId: string, id: string, command: string): Promise<ExecOutcome> {
    const workspace = await this.require(userId, id);
    if (!this.sandbox.enabled) throw new ApiError('Command execution is not enabled on this server', 501, 'sandbox_disabled');

    const key = this.key(userId, id);
    const directory = await mkdtemp(join(tmpdir(), 'fc-ws-'));
    try {
      // The sandbox user is unprivileged and must be able to write here.
      await chmod(directory, 0o777);
      const before = new Map<string, string>();
      const existing = await this.fs.list(key);
      for (const file of existing) {
        const data = await this.fs.read(key, file.path);
        if (!data) continue;
        await this.place(directory, file.path, data);
        before.set(file.path, hash(data));
      }

      const result = await this.sandbox.run({ directory, command });

      const after = await this.collect(directory);
      const changed: string[] = [];
      let used = existing.reduce((sum, file) => sum + file.size, 0);
      for (const [path, data] of after) {
        if (before.get(path) === hash(data)) continue;
        if (data.length > this.limits.maxFileBytes) continue;
        const previousSize = (await this.fs.read(key, path))?.length ?? 0;
        if (used - previousSize + data.length > workspace.quotaBytes) continue;
        if (!before.has(path) && before.size + changed.length >= this.limits.maxFiles) continue;
        await this.fs.write(key, path, data);
        used += data.length - previousSize;
        changed.push(path);
      }
      const removed = [...before.keys()].filter((path) => !after.has(path));
      for (const path of removed) await this.fs.remove(key, path);

      return { ...result, changed, removed };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private key(userId: string, id: string): string { return `${userId}/${id}`; }

  private async place(root: string, path: string, data: Buffer): Promise<void> {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true, mode: 0o777 });
    // mkdir's mode is masked by umask; widen every directory we created so the sandbox user can write in it.
    let current = dirname(target);
    while (current.length > root.length) { await chmod(current, 0o777); current = dirname(current); }
    await writeFile(target, data, { mode: 0o666 });
    await chmod(target, 0o666);
  }

  /** Regular files only. Symlinks and special files created by a command are ignored so they cannot point outside the workspace. */
  private async collect(root: string): Promise<Map<string, Buffer>> {
    const files = new Map<string, Buffer>();
    const walk = async (dir: string, prefix: string): Promise<void> => {
      for (const entry of await readdir(dir)) {
        const full = join(dir, entry);
        const info = await lstat(full);
        const relative = prefix ? `${prefix}/${entry}` : entry;
        if (info.isDirectory()) await walk(full, relative);
        else if (info.isFile() && info.size <= this.limits.maxFileBytes) files.set(relative, await readFile(full));
      }
    };
    await walk(root, '');
    return files;
  }
}

const hash = (data: Buffer): string => createHash('sha256').update(data).digest('hex');
