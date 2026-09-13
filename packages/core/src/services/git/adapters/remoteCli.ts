import { shellQuote, type RemoteConnection, type SshOptionsSource } from '../../remote/connection.js';
import { nodeRemoteExec } from '../../remote/remoteExec.js';
import type { CliRunner } from '../pullRequests.js';

/** Programs the pull request workflow runs; nothing else is ever put on a remote command line. */
const PROGRAMS = new Set(['git', 'gh', 'glab', 'tea', 'az', 'curl']);
const TIMEOUT_MS = 60_000;

/**
 * Runs `git` and the hosting CLIs on the machine a chat works on (over ssh or `wsl.exe`), so a pull
 * request is opened from where the code and the machine's own sign-ins are. Same contract as the
 * local runner: an argument array, never a string for a shell to split; the arguments reach the
 * machine as single quoted words. The tools never prompt (no terminal) and print no colour.
 * `missing` is set when the program is not installed there (exit code 127).
 */
export function createRemoteCliRunner(connection: RemoteConnection, ssh: SshOptionsSource = {}): CliRunner {
  return async (command, args, { cwd, input }) => {
    if (!PROGRAMS.has(command)) throw new Error(`${command} cannot be run on a remote machine from here.`);
    const line = `cd ${shellQuote(cwd)} && env GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1 GLAB_NO_PROMPT=1 NO_COLOR=1 ${command} ${args.map(shellQuote).join(' ')}`;
    try {
      const result = await nodeRemoteExec(connection, { timeoutMs: TIMEOUT_MS, ssh })(line, input === undefined ? undefined : Buffer.from(input, 'utf8'));
      const stderr = result.stderr;
      return { code: result.code, stdout: result.stdout.toString('utf8'), stderr, missing: result.code === 127 };
    } catch (error) {
      // The connection itself failed or timed out: not a missing program.
      return { code: null, stdout: '', stderr: error instanceof Error ? error.message : String(error) };
    }
  };
}
