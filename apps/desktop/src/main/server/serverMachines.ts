/**
 * The saved machines Server mode works on, as core's `ServerMachines` port (`delegate_to_server`)
 * and for starting a Server chat. The machine list is `remoteHost`'s; this only finds one, reads its
 * home folder there and names the local folder that keeps the chat's own data (notes about the machine).
 */
import { mkdirSync } from 'node:fs';
import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { findMachine, type ServerMachineTarget, type ServerMachines } from '@flexcrew/core/services/server/machines.js';

export interface ServerMachinesDeps {
  connections(): Promise<RemoteConnection[]>;
  /** The signed-in user's home on the machine; throws an error in words. */
  home(connection: RemoteConnection): Promise<string>;
  /** The local folder for this machine and folder's own data. */
  dataFolder(connection: RemoteConnection, folder: string): string;
}

export function createServerMachines(deps: ServerMachinesDeps): ServerMachines & { byId(id: unknown): Promise<ServerMachineTarget> } {
  async function target(connection: RemoteConnection): Promise<ServerMachineTarget> {
    const folder = await deps.home(connection);
    const projectRoot = deps.dataFolder(connection, folder);
    mkdirSync(projectRoot, { recursive: true });
    return { connection, folder, projectRoot };
  }
  return {
    async list() {
      return (await deps.connections()).map(connection => ({ id: connection.id, name: connection.name }));
    },
    async resolve(nameOrId) {
      const found = findMachine(await deps.connections(), nameOrId);
      if (!found) throw new Error(`There is no saved machine called "${nameOrId.slice(0, 60)}".`);
      return target(found);
    },
    /** The machine the user picked in the app, by its id only. */
    async byId(id) {
      const found = typeof id === 'string' ? (await deps.connections()).find(connection => connection.id === id) : undefined;
      if (!found) throw new Error('That machine is no longer saved.');
      return target(found);
    },
  };
}
