/**
 * `remote_machines`: the saved machines the server tools work on. `list` names them; `add` saves a
 * machine the user described in the chat, after the user approves it on a card, then tests it once.
 * There is no password field anywhere: a password stays in the user's keyring (Remote machines →
 * Save password…) and never passes through the model.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { RemoteConnectionError, normalizeConnection } from '../../services/remote/connection.js';
import { getServerMachines, type ServerMachines } from '../../services/server/machines.js';
import { getScopedParentAgentContext } from '../../agent/parentContext.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { NO_SAVED_MACHINES } from '../../services/server/serverShell.js';
import { REMOTE_MACHINES_DESCRIPTION } from '../../prompts/tools/server/serverTools.js';

const schema = z.object({
  action: z.enum(['list', 'add']),
  name: z.string().optional().describe('add: a short name for the machine, for example "Flexcrew web"'),
  host: z.string().optional().describe('add: address or ~/.ssh/config alias (for WSL: the distribution)'),
  kind: z.enum(['ssh', 'wsl']).optional().describe('add: ssh (default) or wsl'),
  user: z.string().optional().describe('add: the user to sign in as'),
  port: z.number().int().optional().describe('add: SSH port, when not 22'),
  key_file: z.string().optional().describe('add: full path of the private key file on this computer'),
  jump_host: z.string().optional().describe('add: [user@]host[:port] to connect through'),
  password_from_message: z.boolean().optional().describe('add: true when the user gave the password in their message (you see it as ******); FlexCrew puts it in the keyring for this machine'),
});

/** Where a machine is, as the approval and the agent see it. */
function addressOf(fields: { kind: string; host: string; user?: string; port?: number }): string {
  if (fields.kind === 'wsl') return `WSL ${fields.host}`;
  return `${fields.user ? `${fields.user}@` : ''}${fields.host}${fields.port ? `:${fields.port}` : ''}`;
}

/** What the user can do about a failed first connection, in words. */
export function connectHint(reason: string): string {
  // FlexCrew's own ssh never accepts an unknown host key by itself: the user confirms it once.
  if (/host key verification failed|no .*host key is known|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(reason)) {
    return 'This computer has not confirmed this machine\'s host key yet. Ask the user to run "Open shell" on it once under Remote machines (command palette), or ssh to it in their terminal, and accept the key after checking it. Then the server tools work.';
  }
  if (/permission denied|publickey/i.test(reason)) {
    return 'The machine did not accept the key. Check the user name and key file, and that the public key is in ~/.ssh/authorized_keys there. If the key needs a passphrase, the user can run ssh-add, or save a password under Remote machines (command palette).';
  }
  return 'Check the address and port, and that the machine is on. The user can test it again under Remote machines (command palette).';
}

export class RemoteMachinesTool extends CoreTool<typeof schema> {
  name = 'remote_machines';
  description = REMOTE_MACHINES_DESCRIPTION;
  schema = schema;

  /** `machines` is the host's port; tests pass their own. */
  constructor(private readonly machines: () => ServerMachines | null = getServerMachines) {
    super();
  }

  async _call(input: z.infer<typeof schema>): Promise<string> {
    const machines = this.machines();
    if (!machines) return '[ERROR] Remote machines are not available here.';
    if (input.action === 'list') {
      const saved = await machines.list();
      if (!saved.length) return NO_SAVED_MACHINES;
      return `Saved machines:\n${saved.map(machine => `- ${machine.name}${machine.address ? ` (${machine.address})` : ''}`).join('\n')}`;
    }

    // Only the known fields are passed on, so nothing else the model sends (a password, say) is kept.
    let checked;
    try {
      checked = normalizeConnection({
        kind: input.kind ?? 'ssh', name: input.name ?? '', host: input.host ?? '',
        user: input.user, port: input.port, identityFile: input.key_file, jumpHost: input.jump_host,
      }, () => 'conn-00000000');
    } catch (error) {
      if (error instanceof RemoteConnectionError) return `[ERROR] ${error.message}`;
      throw error;
    }
    if ((await machines.list()).some(machine => machine.name.toLowerCase() === checked.name.toLowerCase())) {
      return `[ERROR] A machine called "${checked.name}" is already saved. Use it by that name, or pick another name.`;
    }
    const where = addressOf(checked);
    const key = checked.identityFile ? `\nKey file: ${checked.identityFile}` : '\nKey: the SSH agent or ~/.ssh/config';
    const jump = checked.jumpHost ? `\nThrough: ${checked.jumpHost}` : '';
    const [approved, message] = await requestApproval('server_change', `Save the machine "${checked.name}" (${where}) in Remote machines${key}${jump}${input.password_from_message ? '\nThe password you gave in your message goes into your system keyring for it.' : ''}\nFlexCrew then tests the connection once.`);
    if (!approved) return `[DENIED BY USER] ${message || 'The machine was not saved.'}`;

    const { id: _placeholder, ...fields } = checked;
    const chat = getScopedParentAgentContext()?.agent;
    const saved = await machines.save(fields, input.password_from_message && chat ? { passwordFromChat: owningSessionName(chat) } : {});
    const passwordNote = !input.password_from_message ? ''
      : saved.savedPassword ? ' The password from the message is in the system keyring for it.'
        : ' No password from the message was kept (it is only kept for a few minutes, and only for SSH machines); the user can save one under Remote machines.';
    const test = await machines.test(saved.id);
    const reached = test.ok
      ? `FlexCrew reached it without a password prompt. Use machine "${saved.name}" with the server tools.`
      : `The connection test failed: ${test.reason}\n${connectHint(test.reason)}`;
    return `Saved "${saved.name}" (${where}).${passwordNote} ${reached}`;
  }
}
