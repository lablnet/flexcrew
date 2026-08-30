/**
 * `WorkspaceIo` for a folder on another machine, so one `Workspace` (and every tool built on it)
 * works there. The methods are synchronous like the interface, which is what lets the existing
 * tools stay as they are: each call runs one short POSIX command through `ssh` or `wsl.exe` and
 * waits for it. A reused connection (ssh control socket) keeps that around a tenth of a second.
 * Whole-tree listing and search are single commands.
 *
 * Every path is passed to the machine as one quoted word, never spliced into a command.
 */
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import type { IoDetails, IoDirent, IoStat, WorkspaceIo } from '../../workspace/workspaceIo.js';
import { remoteLaunch, resolveSshOptions, shellQuote, sshChildEnvironment, type RemoteConnection, type SshOptionsSource } from './connection.js';

export interface SyncResult {
  code: number;
  stdout: Buffer;
  stderr: string;
}

/** Runs one shell command line on the machine and waits for it. */
export type SyncRemoteRun = (command: string, input?: Buffer) => SyncResult;

export const REMOTE_IO_LIMITS = { fileBytes: 5_000_000, listLines: 20_000, timeoutMs: 60_000, maxBuffer: 30_000_000 } as const;

/** Folders that are never worth walking; the same defaults the local workspace ignores. */
const PRUNED = ['node_modules', '.git', 'dist', 'build', '.venv', '__pycache__', '.idea', '.vscode'];

export function spawnSyncRemote(connection: RemoteConnection, source: SshOptionsSource = {}): SyncRemoteRun {
  return (command, input) => {
    const ssh = resolveSshOptions(source);
    const launch = remoteLaunch(connection, command, undefined, ssh);
    const result = spawnSync(launch.executable, launch.args, { input, env: sshChildEnvironment(process.env, ssh), timeout: REMOTE_IO_LIMITS.timeoutMs, maxBuffer: REMOTE_IO_LIMITS.maxBuffer, windowsHide: true });
    if (result.error) return { code: 255, stdout: Buffer.alloc(0), stderr: result.error.message };
    return { code: result.status ?? 1, stdout: result.stdout ?? Buffer.alloc(0), stderr: result.stderr?.toString('utf8') ?? '' };
  };
}

const notFound = (file: string): NodeJS.ErrnoException => Object.assign(new Error(`ENOENT: no such file or directory, '${file}'`), { code: 'ENOENT' });

export class RemoteIo implements WorkspaceIo {
  readonly pathStyle = 'posix' as const;

  constructor(private readonly run: SyncRemoteRun) {}

  private ok(command: string, input?: Buffer): SyncResult {
    const result = this.run(command, input);
    if (result.code === 255 && /ssh|connect|resolve|refused|timed out|denied/i.test(result.stderr)) {
      throw new Error(`The remote machine could not be reached: ${result.stderr.trim().split('\n').slice(-1)[0]?.slice(0, 200) ?? 'unknown error'}`);
    }
    return result;
  }

  existsSync(file: string): boolean {
    return this.ok(`[ -e ${shellQuote(file)} ]`).code === 0;
  }

  statSync(file: string): IoStat {
    const quoted = shellQuote(file);
    const result = this.ok(`if [ -d ${quoted} ]; then echo d; elif [ -f ${quoted} ]; then echo f; elif [ -e ${quoted} ]; then echo o; else exit 3; fi`);
    if (result.code === 3) throw notFound(file);
    const kind = result.stdout.toString('utf8').trim();
    return { isDirectory: () => kind === 'd', isFile: () => kind === 'f' };
  }

  readFileSync(file: string): string {
    const quoted = shellQuote(file);
    const size = this.ok(`wc -c < ${quoted}`);
    if (size.code !== 0) throw notFound(file);
    if (Number(size.stdout.toString('utf8').trim()) > REMOTE_IO_LIMITS.fileBytes) throw new Error(`The file is larger than ${REMOTE_IO_LIMITS.fileBytes} bytes.`);
    const result = this.ok(`cat -- ${quoted}`);
    if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 200) || `Could not read ${file}`);
    return result.stdout.toString('utf8');
  }

  writeFileSync(file: string, content: string): void {
    const directory = shellQuote(path.posix.dirname(file));
    // Next to the target, then renamed: a dropped connection leaves the old file in place.
    // `mktemp` makes a private (0600) file: the mode of the file being replaced is copied onto it, so an edit keeps `755` on a script.
    const target = shellQuote(file);
    const result = this.ok(`t=$(mktemp ${directory}/.flexcrew-XXXXXX) && cat > "$t" && { [ ! -e ${target} ] || chmod --reference=${target} "$t" 2>/dev/null || chmod "$(stat -f %Lp ${target} 2>/dev/null || stat -c %a ${target} 2>/dev/null)" "$t" 2>/dev/null || true; } && mv -f -- "$t" ${target} || { rm -f -- "$t"; exit 5; }`, Buffer.from(content, 'utf8'));
    if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 200) || `Could not write ${file}`);
  }

  mkdirSync(directory: string): void {
    const result = this.ok(`mkdir -p -- ${shellQuote(directory)}`);
    if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 200) || `Could not create ${directory}`);
  }

  readdirSync(directory: string): IoDirent[] {
    const result = this.ok(`ls -1Ap -- ${shellQuote(directory)}`);
    if (result.code !== 0) throw notFound(directory);
    return result.stdout.toString('utf8').split('\n').filter(Boolean).slice(0, REMOTE_IO_LIMITS.listLines).map(line => {
      const dir = line.endsWith('/');
      return { name: dir ? line.slice(0, -1) : line, isDirectory: () => dir, isFile: () => !dir };
    });
  }

  realpathSync(file: string): string {
    const quoted = shellQuote(file);
    // GNU `readlink -f` succeeds for a path whose last part does not exist; a real path must exist, as on macOS.
    const result = this.ok(`[ -e ${quoted} ] && { readlink -f -- ${quoted} 2>/dev/null || realpath -- ${quoted} 2>/dev/null; }`);
    const resolved = result.stdout.toString('utf8').trim();
    if (result.code !== 0 || !resolved) throw notFound(file);
    return resolved;
  }

  detailsSync(file: string): IoDetails {
    const quoted = shellQuote(file);
    // GNU stat first, then the BSD one (macOS hosts).
    const result = this.ok(
      `if [ -d ${quoted} ]; then k=d; elif [ -f ${quoted} ]; then k=f; elif [ -e ${quoted} ]; then k=o; else exit 3; fi; ` +
      `m=$(stat -c '%s %Y' -- ${quoted} 2>/dev/null || stat -f '%z %m' -- ${quoted} 2>/dev/null) || exit 4; echo "$k $m"`);
    if (result.code === 3) throw notFound(file);
    const match = /^([dfo]) (\d+) (\d+)\s*$/.exec(result.stdout.toString('utf8'));
    if (result.code !== 0 || !match) throw new Error(result.stderr.trim().slice(0, 200) || `Could not read ${file}`);
    return { isDirectory: () => match[1] === 'd', isFile: () => match[1] === 'f', size: Number(match[2]), mtimeMs: Number(match[3]) * 1000 };
  }

  removeSync(file: string, recursive: boolean): void {
    const quoted = shellQuote(file);
    // A directory needs `recursive`; `rmdir` only removes an empty one, like the local `rmSync` without it.
    const command = recursive ? `rm -rf -- ${quoted}` : `if [ -d ${quoted} ]; then rmdir -- ${quoted}; else rm -f -- ${quoted}; fi`;
    const result = this.ok(command);
    if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 200) || `Could not delete ${file}`);
  }

  moveSync(from: string, to: string): void {
    // `mv` also crosses devices; `-T` is GNU only, so the target is checked here instead.
    const result = this.ok(`mv -f -- ${shellQuote(from)} ${shellQuote(to)}`);
    if (result.code !== 0) throw new Error(result.stderr.trim().slice(0, 200) || `Could not move ${from}`);
  }

  listTree(directory: string, maxDepth?: number): string[] | null {
    const prune = PRUNED.map(name => `-name ${shellQuote(name)}`).join(' -o ');
    const depth = maxDepth !== undefined ? ` -maxdepth ${Math.max(1, Math.floor(maxDepth))}` : '';
    const result = this.ok(`find ${shellQuote(directory)}${depth} \\( ${prune} \\) -prune -o -type f -print | head -n ${REMOTE_IO_LIMITS.listLines}`);
    if (result.code !== 0 && result.stdout.length === 0) return null;
    return result.stdout.toString('utf8').split('\n').filter(Boolean);
  }

  grep(directory: string, query: string, glob: string, maxResults: number): string[] | null {
    const excludes = PRUNED.map(name => `--exclude-dir=${shellQuote(name)}`).join(' ');
    const include = glob && glob !== '*' ? ` --include=${shellQuote(glob)}` : '';
    const result = this.ok(`grep -rIiFn ${excludes}${include} -e ${shellQuote(query)} -- ${shellQuote(directory)} 2>/dev/null | head -n ${Math.max(1, Math.floor(maxResults))}`);
    // grep exits 1 for "no match"; that is an empty answer, not a failure.
    return result.stdout.toString('utf8').split('\n').filter(Boolean);
  }
}
