import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';

/** The environment Git needs; nothing else of this process (keys, tokens) is handed to it. */
function gitEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { GIT_TERMINAL_PROMPT: '0' };
  for (const key of ['PATH', 'HOME', 'USER', 'LOGNAME', 'USERPROFILE', 'SystemRoot', 'TMPDIR', 'LANG', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM', 'SSH_AUTH_SOCK']) if (process.env[key] !== undefined) env[key] = process.env[key];
  return env;
}

export function ensureWorktree(projectRoot: string, name: string): string {
  // The name becomes a folder and a branch: a plain name only, never a path or something Git reads as an option.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(name) || name.includes('..') || name.endsWith('.lock')) throw new Error('A worktree name may use letters, digits, dots, dashes and underscores only.');
  const worktreesDir = path.join(projectRoot, '.worktrees');
  const wtPath = path.join(worktreesDir, name);

  if (fs.existsSync(wtPath)) {
    return wtPath;
  }

  fs.mkdirSync(worktreesDir, { recursive: true });

  const branch = `flexcrew/${name}`;
  const proc = spawnSync('git', ['worktree', 'add', wtPath, '-b', branch], {
    cwd: projectRoot,
    encoding: 'utf-8',
    env: gitEnvironment(),
  });

  if (proc.status !== 0) {
    // Branch may already exist — try without -b
    const retry = spawnSync('git', ['worktree', 'add', wtPath, branch], {
      cwd: projectRoot,
      encoding: 'utf-8',
      env: gitEnvironment(),
    });
    if (retry.status !== 0) {
      throw new Error(proc.stderr || retry.stderr || 'git worktree add failed');
    }
  }

  return wtPath;
}