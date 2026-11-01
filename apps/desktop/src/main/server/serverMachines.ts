/**
 * The saved machines as core's `ServerMachines` port (`docs/server-agent.md`): the server tools find
 * a machine by name here, and `remote_machines` saves one the user approved in the chat. The list,
 * validation and connection test are `remoteHost`'s; this module adds the machine's home folder,
 * read once with one command and remembered for the machine's address.
 */
import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { connectionAddressKey, isConnectionEnabled } from '@flexcrew/core/services/remote/connection.js';
import { findMachine, type ServerMachine, type ServerMachineTarget, type ServerMachines } from '@flexcrew/core/services/server/machines.js';

export interface ServerMachinesDeps {
  connections(): Promise<RemoteConnection[]>;
  /** The signed-in user's home on the machine; throws an error in words. */
  home(connection: RemoteConnection): Promise<string>;
  /** Save a machine from untrusted fields; returns the whole saved list. */
  save(input: unknown): Promise<RemoteConnection[]>;
  test(id: string): Promise<{ ok: true } | { ok: false; reason: string }>;
  /** The password taken out of a chat's last message, once (`removedSecrets.ts`), or null. */
  takeChatPassword(chat: string): string | null;
  /** Put a password in the keyring for a saved SSH machine. */
  savePassword(id: string, password: string): Promise<void>;
}

/** Where a machine is, without anything secret: `deploy@web.example.com:2222` or `WSL Ubuntu`. */
export function machineAddress(connection: RemoteConnection): string {
  if (connection.kind === 'wsl') return `WSL ${connection.host}`;
  return `${connection.user ? `${connection.user}@` : ''}${connection.host}${connection.port ? `:${connection.port}` : ''}`;
}

const describe = (connection: RemoteConnection): ServerMachine => ({ id: connection.id, name: connection.name, address: machineAddress(connection) });

export function createServerMachines(deps: ServerMachinesDeps): ServerMachines {
  /** Home folders by machine id, kept while the machine's address is the same. */
  const homes = new Map<string, { address: string; home: string }>();

  async function target(connection: RemoteConnection): Promise<ServerMachineTarget> {
    const address = connectionAddressKey(connection);
    const known = homes.get(connection.id);
    if (known && known.address === address) return { connection, folder: known.home };
    const home = await deps.home(connection);
    homes.set(connection.id, { address, home });
    return { connection, folder: home };
  }

  return {
    async list() {
      return (await deps.connections()).filter(isConnectionEnabled).map(describe);
    },
    async resolve(nameOrId) {
      const found = findMachine((await deps.connections()).filter(isConnectionEnabled), nameOrId);
      if (!found) throw new Error(`There is no saved machine called "${nameOrId.slice(0, 60)}".`);
      return target(found);
    },
    async save(input, options = {}) {
      const before = new Set((await deps.connections()).map(connection => connection.id));
      const saved = (await deps.save(input)).find(connection => !before.has(connection.id));
      if (!saved) throw new Error('The machine was not saved.');
      // The password goes from the host's memory to the keyring; the agent only asked for it by chat name.
      const password = options.passwordFromChat ? deps.takeChatPassword(options.passwordFromChat) : null;
      if (password && saved.kind === 'ssh') {
        await deps.savePassword(saved.id, password);
        return { ...describe(saved), savedPassword: true };
      }
      return describe(saved);
    },
    test: id => deps.test(id),
  };
}
