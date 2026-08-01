import { spawnSync } from 'child_process';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { shellQuote } from '../../services/remote/connection.js';
import { spawnSyncRemote } from '../../services/remote/remoteIo.js';
import { remoteControlDir } from '../../services/remote/controlDir.js';

export function runGit(args: string[], timeout: number = 15000): string {
  const ws = CoreTool.workspace;
  const remote = getParentAgentContext()?.agent.config.remote;
  if (ws.remote && remote) {
    // The repository is on the other machine: the same git arguments, quoted, run there.
    const result = spawnSyncRemote(remote.connection, { controlDir: remoteControlDir() })(`cd ${shellQuote(ws.root)} && git ${args.map(shellQuote).join(' ')}`);
    const combined = `${result.stdout.toString('utf8')}\n${result.stderr}`.trim();
    if (result.code === 255 || result.code === 127) return `[ERROR] git could not be run on the remote machine: ${combined.slice(0, 300)}`;
    return combined || `(git ${args.join(' ')} ${result.code === 0 ? 'completed successfully' : `exited ${result.code}`})`;
  }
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
