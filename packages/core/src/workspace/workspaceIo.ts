/**
 * The synchronous filesystem a `Workspace` works on. The default is this computer's disk; a remote
 * machine supplies its own (`services/remote/remoteIo.ts`). Keeping the interface this small is
 * what lets one `Workspace` (and every tool built on it) run in a folder on another machine.
 */
import * as fs from 'node:fs';
import type * as nodePath from 'node:path';

export interface IoDirent {
  name: string;
  isDirectory(): boolean;
  isFile(): boolean;
}

export interface IoStat {
  isFile(): boolean;
  isDirectory(): boolean;
}

/** What `file_info` shows about a path. `mtimeMs` is milliseconds since the epoch. */
export interface IoDetails extends IoStat {
  size: number;
  mtimeMs: number;
}

export interface WorkspaceIo {
  /** Which path rules the machine uses: `posix` for a remote Linux or macOS host. */
  readonly pathStyle: 'native' | 'posix';
  existsSync(file: string): boolean;
  statSync(file: string): IoStat;
  readFileSync(file: string): string;
  writeFileSync(file: string, content: string): void;
  mkdirSync(directory: string): void;
  readdirSync(directory: string): IoDirent[];
  realpathSync(file: string): string;
  /** Size and modification time of a file or directory. Throws `ENOENT` when it does not exist. */
  detailsSync(file: string): IoDetails;
  /** Delete a file, or a directory (`recursive` for one that is not empty). A missing path is not an error. */
  removeSync(file: string, recursive: boolean): void;
  /** Move or rename `from` to `to`, replacing a file at `to`; works across devices. */
  moveSync(from: string, to: string): void;
  /**
   * Optional bulk operations. A remote machine answers one command instead of one per directory or
   * file. `listTree` returns every regular file under `directory` (depth counted from 1), paths
   * absolute; symlinks are not followed. `grep` returns `path:line:text` hits (case-insensitive,
   * fixed string) in files whose name matches `glob`.
   */
  listTree?(directory: string, maxDepth?: number): string[] | null;
  grep?(directory: string, query: string, glob: string, maxResults: number): string[] | null;
}

export const nodeIo: WorkspaceIo = {
  pathStyle: 'native',
  existsSync: file => fs.existsSync(file),
  statSync: file => fs.statSync(file),
  readFileSync: file => fs.readFileSync(file, { encoding: 'utf-8' }),
  writeFileSync: (file, content) => fs.writeFileSync(file, content, { encoding: 'utf-8' }),
  mkdirSync: directory => { fs.mkdirSync(directory, { recursive: true }); },
  readdirSync: directory => fs.readdirSync(directory, { withFileTypes: true }),
  realpathSync: file => fs.realpathSync(file),
  detailsSync: file => {
    const stat = fs.statSync(file);
    return { isFile: () => stat.isFile(), isDirectory: () => stat.isDirectory(), size: stat.size, mtimeMs: stat.mtimeMs };
  },
  removeSync: (file, recursive) => {
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) fs.rmSync(file, { recursive, force: true });
    else fs.rmSync(file, { force: true });
  },
  moveSync: (from, to) => {
    try {
      fs.renameSync(from, to);
    } catch {
      // A different device: copy, then remove the original.
      fs.cpSync(from, to, { recursive: true });
      fs.rmSync(from, { recursive: true, force: true });
    }
  },
};

export type PathApi = typeof nodePath;
