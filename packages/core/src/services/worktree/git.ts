import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { pickEnvironment } from '../../utils/environment.js';

const GIT_ENV_ALLOWLIST = [
  'PATH', 'HOME', 'USER', 'LOGNAME', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE',
  'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP', 'ComSpec', 'PATHEXT', 'HOMEDRIVE', 'HOMEPATH',
] as const;

export interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

/**
 * Run `git` with an argument array (never a shell string) in `cwd`. Git never prompts, and it
 * gets an allowlisted environment: these are local repository operations, not network ones.
 */
export function git(cwd: string, args: readonly string[]): GitResult {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...pickEnvironment(process.env, GIT_ENV_ALLOWLIST), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' },
  });
  return { ok: result.status === 0, stdout: result.stdout ?? '', stderr: (result.stderr ?? '') || (result.error?.message ?? '') };
}

/** Like `git`, but returns the raw bytes of stdout (file contents), or null when the command failed. */
export function gitBytes(cwd: string, args: readonly string[]): Buffer | null {
  const result = spawnSync('git', args, {
    cwd,
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...pickEnvironment(process.env, GIT_ENV_ALLOWLIST), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' },
  });
  return result.status === 0 && Buffer.isBuffer(result.stdout) ? result.stdout : null;
}

/**
 * The top folder of the repository that contains `folder`, or null when it is not in one. In this
 * system's own form: Git prints `C:/Users/...` on Windows, which would never equal a folder written
 * `C:\Users\...` by everything else.
 */
export function repositoryRoot(folder: string): string | null {
  const result = git(folder, ['rev-parse', '--show-toplevel']);
  const root = result.stdout.trim();
  return result.ok && root ? path.resolve(root) : null;
}
