/** Runs a shell command on a remote machine (SSH or WSL) for a chat whose folder is there. */
import { currentToolSignal } from '../services/agent/interrupt.js';
import type { RemoteConnection } from '../services/remote/connection.js';
import { nodeRemoteExec } from '../services/remote/remoteExec.js';
import { sshOptionsFor } from '../services/remote/askpass.js';
import type { CommandResult, CommandRunOptions } from '../types/execution.js';

const MAX_OUTPUT_CHARS = 1_000_000;

export async function runOnRemote(command: string, opts: CommandRunOptions, connection: RemoteConnection): Promise<CommandResult> {
  try {
    const result = await nodeRemoteExec(connection, { cwd: opts.cwd, timeoutMs: opts.timeout * 1000, signal: currentToolSignal(), ssh: () => sshOptionsFor(connection) })(command);
    return {
      exitCode: result.code,
      stdout: result.stdout.toString('utf8').slice(0, MAX_OUTPUT_CHARS),
      stderr: result.stderr.slice(0, MAX_OUTPUT_CHARS),
      tier: 'ssh',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A timeout keeps the exit code the workflow tools already read as "timed out".
    return { exitCode: /timed out/i.test(message) ? 124 : 1, stdout: '', stderr: `[REMOTE] ${message}`, tier: 'ssh' };
  }
}
