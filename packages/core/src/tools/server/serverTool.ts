/**
 * What every server tool shares: the saved machine a call names, sudo, the approval for a change and
 * how text from the machine is handed to the model (secrets masked, marked as untrusted).
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { untrustedPageContent } from '../../services/agent/untrustedContent.js';
import { withSudo } from '../../services/server/serverCommands.js';
import { ServerInputError } from '../../services/server/serverInput.js';
import { SECRET_PATH_REFUSAL, isSecretPath, maskSecrets } from '../../services/server/serverSecrets.js';
import { realpathLine } from '../../services/remote/remotePosix.js';
import { shellQuote } from '../../utils/shellQuote.js';
import {
  SERVER_TIMEOUTS, describeFailure, savedMachineShell,
  type ServerShell, type ServerShellResolver, type ServerShellResult,
} from '../../services/server/serverShell.js';

/** The argument every server tool takes: which saved machine to work on. */
export const machineField = z.string().describe('The saved machine to work on, by its name (remote_machines lists them)');

export abstract class ServerTool<S extends z.ZodObject<any>> extends CoreTool<S> {
  /** `shellFor` finds the machine a call names; tests pass a fake machine. */
  constructor(private readonly shellFor: ServerShellResolver = savedMachineShell) {
    super();
  }

  /** The tool's work on the named machine. Input errors become an `[ERROR]` line for the agent. */
  protected abstract work(input: z.infer<S>, shell: ServerShell): Promise<string>;

  // `any`: LangChain types the parsed input more loosely than `z.infer`; `work` gets the precise type.
  async _call(input: any): Promise<string> {
    try {
      const shell = await this.shellFor(String(input?.machine ?? ''));
      return await this.work(input, shell);
    } catch (error) {
      if (error instanceof ServerInputError) return `[ERROR] ${error.message}`;
      throw error;
    }
  }

  /** A line as it runs: as root without a prompt when `sudo` is set. */
  protected sudoLine(line: string, sudo: boolean): string {
    return withSudo(line, sudo);
  }

  /** Runs one line, as root without a prompt when `sudo` is set. */
  protected run(shell: ServerShell, line: string, sudo = false, options: { input?: string; change?: boolean } = {}): Promise<ServerShellResult> {
    return shell.run(withSudo(line, sudo), { input: options.input, timeoutMs: options.change ? SERVER_TIMEOUTS.changeMs : SERVER_TIMEOUTS.readMs });
  }

  /** The real path of something on the machine (links followed), or null when nothing is there. */
  protected async realPath(shell: ServerShell, file: string, sudo = false): Promise<string | null> {
    const result = await this.run(shell, realpathLine(shellQuote(file)), sudo);
    const real = result.code === 0 ? result.stdout.trim().split('\n')[0] : '';
    return real && real.startsWith('/') ? real : null;
  }

  /**
   * The path to read for a file the agent asked for: its real path (links followed). Refused when
   * the path, or what it links to, holds secrets, so a link cannot reach a key or a password file.
   */
  protected async readablePath(shell: ServerShell, asked: string, sudo = false): Promise<string> {
    if (isSecretPath(asked)) throw new ServerInputError(SECRET_PATH_REFUSAL);
    const real = (await this.realPath(shell, asked, sudo)) ?? asked;
    if (isSecretPath(real)) throw new ServerInputError(SECRET_PATH_REFUSAL);
    return real;
  }

  /** The `[ERROR]` line for a failed command, or null when it worked. */
  protected failure(shell: ServerShell, result: ServerShellResult): string | null {
    const reason = describeFailure(result, shell.machine);
    return reason ? `[ERROR] ${reason}` : null;
  }

  /**
   * Ask the user before a change (`server_change` is a sensitive kind: always asked, never
   * remembered). The card says what happens on which machine, the command as a person would type it
   * (not the wrapper FlexCrew runs it in), and "as root" in words when sudo is used. Returns the
   * refusal to give the agent, or null.
   */
  protected async approveChange(shell: ServerShell, what: string, sudo: boolean, options: { command?: string; extra?: string } = {}): Promise<string | null> {
    const lines = [`${what} on ${shell.machine} (${shell.address})${sudo ? ', as root (sudo)' : ''}`];
    if (options.command) lines.push(`Command: ${options.command}`);
    if (options.extra) lines.push('', options.extra);
    const [approved, message] = await requestApproval('server_change', lines.join('\n'));
    return approved ? null : `[DENIED BY USER] ${message || 'The change was not approved.'} Nothing was changed on ${shell.machine}.`;
  }

  /** Text read from the machine, as the model may see it: secrets masked, fenced as untrusted. */
  protected fromMachine(shell: ServerShell, label: string, text: string): string {
    return untrustedPageContent(`${label} (from ${shell.machine})`, maskSecrets(text));
  }
}
