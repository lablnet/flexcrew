/**
 * The port the Server tools run their command lines through, and the adapter that runs them on the
 * chat's saved machine over ssh or WSL. Tools receive a `ServerShellFactory`, so tests can hand them
 * a fake machine without a network or a POSIX shell.
 */
import type { AgentConfig } from '../../types/core.js';
import { currentToolSignal } from '../agent/interrupt.js';
import { sshOptionsFor } from '../remote/askpass.js';
import { nodeRemoteExec } from '../remote/remoteExec.js';
import { transportProblem } from '../remote/remotePosix.js';
import type { RemoteConnection } from '../remote/connection.js';
import { maskSecrets } from './serverSecrets.js';

export interface ServerShellResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface ServerShell {
  /** The machine's name as the user saved it, for messages and approvals. */
  readonly machine: string;
  /** Where it is: `user@host` for ssh, `WSL <distro>` for WSL. */
  readonly address: string;
  /** The saved machine's id (`conn-…`), for what is kept per machine such as log watches. */
  readonly machineId: string;
  /** The signed-in user's home there, when the chat knows it (backups of changed files go under it). */
  readonly home?: string;
  run(line: string, options?: { input?: string; timeoutMs?: number }): Promise<ServerShellResult>;
}

/** The shell for an agent's machine, or null when the chat has none. */
export type ServerShellFactory = (config: AgentConfig) => ServerShell | null;

/** Longest a Server tool waits for one command. Package installs are the slow ones. */
export const SERVER_TIMEOUTS = { readMs: 60_000, changeMs: 15 * 60_000 } as const;
const OUTPUT_CHARS = 200_000;

export const NO_MACHINE = '[ERROR] This chat is not connected to a machine. Start a Server chat on one of your saved machines.';

/**
 * Runs on a saved machine, in the signed-in user's home, with the running tool's stop signal (none
 * outside a tool, for instance in a log watch check).
 */
export function serverShellForConnection(connection: RemoteConnection, home?: string): ServerShell {
  return {
    machine: connection.name,
    ...(home ? { home } : {}),
    machineId: connection.id,
    address: connection.kind === 'wsl' ? `WSL ${connection.host}` : `${connection.user ? `${connection.user}@` : ''}${connection.host}`,
    async run(line, options = {}) {
      try {
        const exec = nodeRemoteExec(connection, {
          timeoutMs: options.timeoutMs ?? SERVER_TIMEOUTS.readMs,
          signal: currentToolSignal(),
          ssh: () => sshOptionsFor(connection),
        });
        const result = await exec(line, options.input === undefined ? undefined : Buffer.from(options.input, 'utf8'));
        return { code: result.code, stdout: result.stdout.toString('utf8').slice(0, OUTPUT_CHARS), stderr: result.stderr };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { code: /timed out/i.test(message) ? 124 : 1, stdout: '', stderr: message };
      }
    },
  };
}

/** The shell for the machine in `config.remote`, or null for a chat on this computer. */
export const remoteServerShell: ServerShellFactory = (config) => (config.remote ? serverShellForConnection(config.remote.connection, config.remote.folder) : null);

/** Told when `sudo -n` refuses because it would have to ask for a password. */
export const SUDO_NEEDS_PASSWORD =
  'sudo on this machine needs a password, and FlexCrew never types or stores one. Ask the user to run this step in their own terminal, or to allow it without a password for this user.';

/**
 * Why a command failed, in words, or null when it did not fail. Connection problems, sudo password
 * prompts and missing permissions get their own sentence; anything else gives the exit code and the
 * last lines of the error output.
 */
export function describeFailure(result: ServerShellResult, machine: string): string | null {
  if (result.code === 0) return null;
  const transport = transportProblem(result);
  if (transport) return transport;
  if (result.code === 124) return `The command took too long on ${machine} and was stopped.`;
  if (/sudo: (a password is required|a terminal is required)/i.test(result.stderr)) return SUDO_NEEDS_PASSWORD;
  // The machine's own words may hold a secret; FlexCrew's sentences above do not.
  const tail = maskSecrets(result.stderr.trim().split('\n').slice(-6).join('\n'));
  const denied = /permission denied|access denied|not permitted|must be root|are you root|interactive authentication required/i.test(result.stderr);
  return `${tail || `The command ended with exit code ${result.code}.`}${denied ? '\nThis needs more rights. Try again with sudo: true.' : ''}`;
}
