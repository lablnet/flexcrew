/**
 * The filesystem a workspace lives on. Today's tools use the local `fs` directly; this port is the
 * seam that lets the same operations run on another machine. Two adapters: `LocalWorkspaceFs` and
 * `RemoteWorkspaceFs`, which does everything with POSIX commands over a `RemoteExec` (ssh, wsl.exe,
 * or a local shell in tests), so the remote machine needs nothing installed.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { shellQuote } from './connection.js';

export interface FsStat {
  kind: 'file' | 'directory';
  size: number;
  mtimeMs: number;
}

export interface FsEntry {
  name: string;
  kind: 'file' | 'directory';
}

export class WorkspaceFsError extends Error {}

export interface WorkspaceFs {
  /** `null` when nothing is there. */
  stat(file: string): Promise<FsStat | null>;
  readFile(file: string, maxBytes?: number): Promise<Buffer>;
  /** Replaces the file in one step (a partly written file is never visible). Parents must exist. */
  writeFile(file: string, data: Buffer): Promise<void>;
  list(directory: string): Promise<FsEntry[]>;
}

export const FS_LIMITS = { readBytes: 20_000_000, entries: 5_000 } as const;

export class LocalWorkspaceFs implements WorkspaceFs {
  async stat(file: string): Promise<FsStat | null> {
    try {
      const info = await fs.stat(file);
      return { kind: info.isDirectory() ? 'directory' : 'file', size: info.size, mtimeMs: info.mtimeMs };
    } catch {
      return null;
    }
  }

  async readFile(file: string, maxBytes: number = FS_LIMITS.readBytes): Promise<Buffer> {
    const info = await this.stat(file);
    if (!info || info.kind !== 'file') throw new WorkspaceFsError(`${file} is not a file.`);
    if (info.size > maxBytes) throw new WorkspaceFsError(`${file} is larger than ${maxBytes} bytes.`);
    return fs.readFile(file);
  }

  async writeFile(file: string, data: Buffer): Promise<void> {
    const temp = path.join(path.dirname(file), `.flexcrew-${process.pid}-${Date.now()}.tmp`);
    await fs.writeFile(temp, data);
    await fs.rename(temp, file);
  }

  async list(directory: string): Promise<FsEntry[]> {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    return entries.slice(0, FS_LIMITS.entries).map(entry => ({ name: entry.name, kind: entry.isDirectory() ? 'directory' as const : 'file' as const }));
  }
}

export interface RemoteExecResult {
  code: number;
  stdout: Buffer;
  stderr: string;
}

/** Runs one shell command line on the machine, optionally feeding it standard input. */
export type RemoteExec = (command: string, input?: Buffer) => Promise<RemoteExecResult>;

export class RemoteWorkspaceFs implements WorkspaceFs {
  constructor(private readonly exec: RemoteExec) {}

  private async run(command: string, input?: Buffer): Promise<RemoteExecResult> {
    return this.exec(command, input);
  }

  async stat(file: string): Promise<FsStat | null> {
    const quoted = shellQuote(file);
    // GNU stat first, then the BSD one (macOS hosts).
    const result = await this.run(
      `if [ -d ${quoted} ]; then k=directory; elif [ -f ${quoted} ]; then k=file; else exit 3; fi; ` +
      `m=$(stat -c '%s %Y' -- ${quoted} 2>/dev/null || stat -f '%z %m' -- ${quoted} 2>/dev/null) || exit 4; echo "$k $m"`);
    if (result.code === 3) return null;
    const match = /^(file|directory) (\d+) (\d+)\s*$/.exec(result.stdout.toString('utf8'));
    if (result.code !== 0 || !match) throw new WorkspaceFsError(`Could not read ${file}: ${result.stderr.trim().slice(0, 200) || 'unknown error'}`);
    return { kind: match[1] as FsStat['kind'], size: Number(match[2]), mtimeMs: Number(match[3]) * 1000 };
  }

  async readFile(file: string, maxBytes: number = FS_LIMITS.readBytes): Promise<Buffer> {
    const info = await this.stat(file);
    if (!info || info.kind !== 'file') throw new WorkspaceFsError(`${file} is not a file.`);
    if (info.size > maxBytes) throw new WorkspaceFsError(`${file} is larger than ${maxBytes} bytes.`);
    const result = await this.run(`cat -- ${shellQuote(file)}`);
    if (result.code !== 0) throw new WorkspaceFsError(`Could not read ${file}: ${result.stderr.trim().slice(0, 200)}`);
    return result.stdout;
  }

  async writeFile(file: string, data: Buffer): Promise<void> {
    const quoted = shellQuote(file);
    const directory = shellQuote(path.posix.dirname(file));
    // Write next to the target, then rename, so a dropped connection leaves the old file.
    const result = await this.run(`t=$(mktemp ${directory}/.flexcrew-XXXXXX) && cat > "$t" && mv -f -- "$t" ${quoted} || { rm -f -- "$t"; exit 5; }`, data);
    if (result.code !== 0) throw new WorkspaceFsError(`Could not write ${file}: ${result.stderr.trim().slice(0, 200) || 'unknown error'}`);
  }

  async list(directory: string): Promise<FsEntry[]> {
    const result = await this.run(`ls -1Ap -- ${shellQuote(directory)}`);
    if (result.code !== 0) throw new WorkspaceFsError(`Could not list ${directory}: ${result.stderr.trim().slice(0, 200)}`);
    return result.stdout.toString('utf8').split('\n').filter(Boolean).slice(0, FS_LIMITS.entries)
      .map(line => (line.endsWith('/') ? { name: line.slice(0, -1), kind: 'directory' as const } : { name: line, kind: 'file' as const }));
  }
}
