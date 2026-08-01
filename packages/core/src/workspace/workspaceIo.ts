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
};

export type PathApi = typeof nodePath;
