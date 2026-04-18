import { spawnSync } from 'child_process';
import { CoreTool } from '../base.js';

export function runGit(args: string[], timeout: number = 15000): string {
  const ws = CoreTool.workspace;
  try {
    const proc = spawnSync('git', args, {
      cwd: ws.root,
      encoding: 'utf-8',
      timeout,
    });

    const stdout = proc.stdout || '';
    const stderr = proc.stderr || '';
    const combined = (stdout + '\n' + stderr).trim();

    if (proc.status !== 0 && proc.status !== null) {
      return combined || `(git ${args.join(' ')} exited ${proc.status})`;
    }

    return combined || `(git ${args.join(' ')} completed successfully)`;
  } catch (e: any) {
    if (e.code === 'ENOENT') {
      return '[ERROR] git is not installed or not in PATH';
    }
    return `[ERROR] git failed: ${e.message || e}`;
  }
}
