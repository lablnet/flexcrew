/**
 * The saved machines an agent may hand server work to (`delegate_to_server`). The host owns the list
 * (desktop: `main/remote/remoteHost.ts`) and sets this port once; core only asks it for names and for
 * the machine one name means. Without a host there are no machines, so the tool says so.
 */
import type { RemoteConnection } from '../remote/connection.js';

export interface ServerMachine {
  id: string;
  name: string;
}

/** Everything a Server helper needs to work on a machine. */
export interface ServerMachineTarget {
  connection: RemoteConnection;
  /** The working folder there: the signed-in user's home. */
  folder: string;
  /** Where the helper's own data (memory about this machine) lives on this computer. */
  projectRoot: string;
}

export interface ServerMachines {
  list(): Promise<ServerMachine[]>;
  /** The machine with this id or name (names compared without case), ready to work on. Throws an error in words. */
  resolve(nameOrId: string): Promise<ServerMachineTarget>;
}

let machines: ServerMachines | null = null;

/** Set by the host at start-up; `null` removes it (tests). */
export function setServerMachines(next: ServerMachines | null): void {
  machines = next;
}

export function getServerMachines(): ServerMachines | null {
  return machines;
}

/** The saved machine a name or id means, or null. Exact id first, then the name ignoring case; an ambiguous name is null. */
export function findMachine<T extends ServerMachine>(list: readonly T[], nameOrId: string): T | null {
  const wanted = nameOrId.trim();
  const byId = list.find(machine => machine.id === wanted);
  if (byId) return byId;
  const byName = list.filter(machine => machine.name.toLowerCase() === wanted.toLowerCase());
  return byName.length === 1 ? byName[0]! : null;
}
