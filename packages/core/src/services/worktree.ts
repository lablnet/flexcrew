import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';

export function ensureWorktree(projectRoot: string, name: string): string {
  const worktreesDir = path.join(projectRoot, '.worktrees');
  const wtPath = path.join(worktreesDir, name);

  if (fs.existsSync(wtPath)) {
    return wtPath;
  }

  fs.mkdirSync(worktreesDir, { recursive: true });

  const branch = `agentbuild/${name}`;
  const proc = spawnSync('git', ['worktree', 'add', wtPath, '-b', branch], {
    cwd: projectRoot,
    encoding: 'utf-8',
  });

  if (proc.status !== 0) {
    // Branch may already exist — try without -b
    const retry = spawnSync('git', ['worktree', 'add', wtPath, branch], {
      cwd: projectRoot,
      encoding: 'utf-8',
    });
    if (retry.status !== 0) {
      throw new Error(proc.stderr || retry.stderr || 'git worktree add failed');
    }
  }

  return wtPath;
}