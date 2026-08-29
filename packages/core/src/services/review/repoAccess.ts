/**
 * What the Changes pane needs from a folder and its Git repository, behind one interface so the same
 * rules work on this computer and on a machine reached over ssh. The remote form runs one short
 * POSIX command per call (like `RemoteIo`) and needs only `git`, `cat`, `wc`, `mv`, `rm`, `mktemp`.
 * Paths are passed to the machine as single quoted words, never spliced into a command.
 */
import * as fs from 'node:fs';
import * as nodePath from 'node:path';
import { git, gitBytes, repositoryRoot } from '../worktree/git.js';
import type { GitResult } from '../worktree/git.js';
import { shellQuote } from '../remote/connection.js';
import type { SyncRemoteRun } from '../remote/remoteIo.js';

export type PathKind = 'file' | 'directory' | 'symlink' | 'other';

export interface RepoAccess {
  /** Path rules of the machine the folder is on. */
  readonly path: typeof nodePath.posix;
  git(cwd: string, args: readonly string[]): GitResult;
  /** Raw stdout of a git command (file contents), or null when it failed. */
  gitBytes(cwd: string, args: readonly string[]): Buffer | null;
  repositoryRoot(folder: string): string | null;
  realpath(file: string): string;
  exists(file: string): boolean;
  /** What the path is, without following a symlink; null when it does not exist. */
  kindOf(file: string): PathKind | null;
  /** Size in bytes of a regular file. */
  sizeOf(file: string): number;
  /** Size, modification time (ms) and permission bits of a file (a symlink is followed). */
  statOf(file: string): { size: number; mtimeMs: number; mode: number };
  /** Whether this user may write to the file. */
  isWritable(file: string): boolean;
  readFile(file: string): Buffer;
  /** Write through a temporary file next to the target and rename; keeps the mode of a file that was there. */
  writeFileAtomic(file: string, data: Buffer): void;
  remove(file: string): void;
  mkdirp(directory: string): void;
  /** Names of the entries of a folder (hidden ones included); empty when it cannot be read. */
  listDir(directory: string): string[];
  /** Copy a regular file to `to` unless something is already there. Returns whether it was copied. */
  copyFileExclusive(from: string, to: string): boolean;
}

/** This computer. The path rules are the platform's own (Windows paths use backslashes). */
export const localRepoAccess: RepoAccess = {
  path: nodePath as typeof nodePath.posix,
  git: (cwd, args) => git(cwd, args),
  gitBytes: (cwd, args) => gitBytes(cwd, args),
  repositoryRoot: folder => repositoryRoot(folder),
  realpath: file => fs.realpathSync(file),
  exists: file => fs.existsSync(file),
  kindOf: file => {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    return !stat ? null : stat.isFile() ? 'file' : stat.isDirectory() ? 'directory' : stat.isSymbolicLink() ? 'symlink' : 'other';
  },
  sizeOf: file => fs.lstatSync(file).size,
  statOf: file => {
    const stat = fs.statSync(file);
    return { size: stat.size, mtimeMs: stat.mtimeMs, mode: stat.mode & 0o777 };
  },
  isWritable: file => {
    try {
      fs.accessSync(file, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  },
  readFile: file => fs.readFileSync(file),
  writeFileAtomic: (file, data) => {
    const existing = fs.lstatSync(file, { throwIfNoEntry: false });
    const temporary = `${file}.${process.pid}.revert.tmp`;
    try {
      fs.writeFileSync(temporary, data, existing ? { mode: existing.mode & 0o777 } : undefined);
      fs.renameSync(temporary, file);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
  },
  remove: file => { fs.rmSync(file, { force: true }); },
  mkdirp: directory => { fs.mkdirSync(directory, { recursive: true }); },
  listDir: directory => {
    try {
      return fs.readdirSync(directory);
    } catch {
      return [];
    }
  },
  copyFileExclusive: (from, to) => {
    if (fs.existsSync(to)) return false;
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
    return true;
  },
};

const GIT_ENV = 'GIT_TERMINAL_PROMPT=0 GIT_OPTIONAL_LOCKS=0 LC_ALL=C';

/** A folder on another machine. `run` executes one shell line there and waits (see `spawnSyncRemote`). */
export function remoteRepoAccess(run: SyncRemoteRun): RepoAccess {
  const ok = (command: string, input?: Buffer) => {
    const result = run(command, input);
    if (result.code === 255 && /ssh|connect|resolve|refused|timed out|denied/i.test(result.stderr)) {
      throw new Error(`The remote machine could not be reached: ${result.stderr.trim().split('\n').slice(-1)[0]?.slice(0, 200) ?? 'unknown error'}`);
    }
    return result;
  };
  const gitLine = (cwd: string, args: readonly string[]) => `cd ${shellQuote(cwd)} && env ${GIT_ENV} git ${args.map(shellQuote).join(' ')}`;
  const fail = (result: { stderr: string }, what: string) => new Error(result.stderr.trim().split('\n').slice(-1)[0]?.slice(0, 200) || what);

  return {
    path: nodePath.posix,
    git(cwd, args) {
      const result = ok(gitLine(cwd, args));
      return { ok: result.code === 0, stdout: result.stdout.toString('utf8'), stderr: result.stderr };
    },
    gitBytes(cwd, args) {
      const result = ok(gitLine(cwd, args));
      return result.code === 0 ? result.stdout : null;
    },
    repositoryRoot(folder) {
      const result = ok(gitLine(folder, ['rev-parse', '--show-toplevel']));
      const root = result.stdout.toString('utf8').trim();
      return result.code === 0 && root ? root : null;
    },
    realpath(file) {
      const quoted = shellQuote(file);
      // GNU `readlink -f` succeeds for a path whose last part does not exist; a real path must exist, as on macOS.
      const result = ok(`[ -e ${quoted} ] && { readlink -f -- ${quoted} 2>/dev/null || realpath -- ${quoted} 2>/dev/null; }`);
      const resolved = result.stdout.toString('utf8').trim();
      if (result.code !== 0 || !resolved) throw Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
      return resolved;
    },
    exists: file => ok(`[ -e ${shellQuote(file)} ] || [ -L ${shellQuote(file)} ]`).code === 0,
    kindOf(file) {
      const quoted = shellQuote(file);
      const result = ok(`if [ -L ${quoted} ]; then echo l; elif [ -f ${quoted} ]; then echo f; elif [ -d ${quoted} ]; then echo d; elif [ -e ${quoted} ]; then echo o; else exit 3; fi`);
      if (result.code === 3) return null;
      const kind = result.stdout.toString('utf8').trim();
      return kind === 'f' ? 'file' : kind === 'd' ? 'directory' : kind === 'l' ? 'symlink' : 'other';
    },
    sizeOf(file) {
      const result = ok(`wc -c < ${shellQuote(file)}`);
      const size = Number(result.stdout.toString('utf8').trim());
      if (result.code !== 0 || !Number.isFinite(size)) throw fail(result, `Could not read ${file}`);
      return size;
    },
    statOf(file) {
      const quoted = shellQuote(file);
      // GNU stat first, then the BSD one (macOS hosts).
      const result = ok(`stat -c '%s %Y %a' -- ${quoted} 2>/dev/null || stat -f '%z %m %Lp' -- ${quoted}`);
      const match = /^(\d+) (\d+) ([0-7]+)\s*$/.exec(result.stdout.toString('utf8'));
      if (result.code !== 0 || !match) throw fail(result, `Could not read ${file}`);
      return { size: Number(match[1]), mtimeMs: Number(match[2]) * 1000, mode: parseInt(match[3]!, 8) };
    },
    isWritable: file => ok(`[ -w ${shellQuote(file)} ]`).code === 0,
    readFile(file) {
      const result = ok(`cat -- ${shellQuote(file)}`);
      if (result.code !== 0) throw fail(result, `Could not read ${file}`);
      return result.stdout;
    },
    writeFileAtomic(file, data) {
      const quoted = shellQuote(file);
      const directory = shellQuote(nodePath.posix.dirname(file));
      // The temporary file is created 0600; a file that existed keeps the mode it had (GNU stat, then BSD).
      const result = ok(
        `t=$(mktemp ${directory}/.flexcrew-XXXXXX) && cat > "$t" && ` +
        `{ if [ -f ${quoted} ]; then m=$(stat -c %a -- ${quoted} 2>/dev/null || stat -f %Lp -- ${quoted} 2>/dev/null); [ -n "$m" ] && chmod "$m" "$t"; else chmod 644 "$t"; fi; true; } && ` +
        `mv -f -- "$t" ${quoted} || { rm -f -- "$t"; exit 5; }`, data);
      if (result.code !== 0) throw fail(result, `Could not write ${file}`);
    },
    remove(file) {
      const result = ok(`rm -f -- ${shellQuote(file)}`);
      if (result.code !== 0) throw fail(result, `Could not delete ${file}`);
    },
    mkdirp(directory) {
      const result = ok(`mkdir -p -- ${shellQuote(directory)}`);
      if (result.code !== 0) throw fail(result, `Could not create ${directory}`);
    },
    listDir(directory) {
      const result = ok(`ls -1A -- ${shellQuote(directory)}`);
      return result.code === 0 ? result.stdout.toString('utf8').split('\n').filter(Boolean) : [];
    },
    copyFileExclusive(from, to) {
      // Exit 4: something is already at the target. `cp` on a regular file only (the caller checked the kind).
      const result = ok(`if [ -e ${shellQuote(to)} ] || [ -L ${shellQuote(to)} ]; then exit 4; fi; cp -- ${shellQuote(from)} ${shellQuote(to)}`);
      if (result.code === 4) return false;
      if (result.code !== 0) throw fail(result, `Could not copy ${from}`);
      return true;
    },
  };
}
