/** `server_run`: one shell command on a saved machine, always approved by the user. */
import { z } from 'zod';
import { ServerTool, machineField } from './serverTool.js';
import type { ServerShell } from '../../services/server/serverShell.js';
import { ServerInputError } from '../../services/server/serverInput.js';
import { evaluateCommandPolicy } from '../../execution/commandPolicy.js';
import { SERVER_RUN_DESCRIPTION } from '../../prompts/tools/server/serverTools.js';

const schema = z.object({
  machine: machineField,
  command: z.string().describe('The shell command to run on the machine'),
  timeout_seconds: z.number().int().optional().describe('1 to 900 (default 120)'),
  sudo: z.boolean().optional().describe('Run as root with sudo -n. Only after a call failed for lack of rights.'),
});

export const SERVER_RUN_LIMITS = { commandChars: 4000, defaultSeconds: 120, maxSeconds: 900, outputLines: 300 } as const;

export class ServerRunTool extends ServerTool<typeof schema> {
  name = 'server_run';
  description = SERVER_RUN_DESCRIPTION;
  schema = schema;

  protected async work(input: z.infer<typeof schema>, shell: ServerShell): Promise<string> {
    const command = input.command.trim();
    if (!command || command.length > SERVER_RUN_LIMITS.commandChars || command.includes('\u0000')) {
      throw new ServerInputError(`Give one command of up to ${SERVER_RUN_LIMITS.commandChars} characters.`);
    }
    // The same blocks as a local shell command (rm -rf /, mkfs, a download piped into a shell, …).
    const blocked = evaluateCommandPolicy(command);
    if (blocked) return `[POLICY BLOCKED] ${blocked}`;
    const seconds = input.timeout_seconds ?? SERVER_RUN_LIMITS.defaultSeconds;
    if (seconds < 1 || seconds > SERVER_RUN_LIMITS.maxSeconds) throw new ServerInputError(`timeout_seconds must be 1 to ${SERVER_RUN_LIMITS.maxSeconds}.`);
    const sudo = input.sudo ?? false;
    const refused = await this.approveChange(shell, 'Run a command', sudo, { command });
    if (refused) return refused;
    const result = await shell.run(this.sudoLine(command, sudo), { timeoutMs: seconds * 1000 });
    const output = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join('\n').split('\n').slice(-SERVER_RUN_LIMITS.outputLines).join('\n');
    const failed = this.failure(shell, result);
    const body = this.fromMachine(shell, `Output of the command`, output || '(no output)');
    return `${failed ?? `Exit code 0 on ${shell.machine}.`}\n${body}`;
  }
}
