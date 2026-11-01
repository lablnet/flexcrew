/**
 * The saved machines the server tools work on. The host owns the list (desktop:
 * `main/remote/remoteHost.ts`) and sets this port once; core asks it for names, for the machine one
 * name means, and to save a machine the user approved in the chat. Without a host there are no
 * machines, so the tools say so. Core never reads the saved-machine file itself.
 */
import type { RemoteConnection } from '../remote/connection.js';

export interface ServerMachine {
  id: string;
  name: string;
  /** Where it is, for the agent and approvals: `deploy@web.example.com:2222` or `WSL Ubuntu`. Never a secret. */
  address?: string;
}

/** What a tool needs to work on a machine. */
export interface ServerMachineTarget {
  connection: RemoteConnection;
  /** The signed-in user's home there (backups of changed files go under it). */
  folder: string;
}

export interface ServerMachines {
  list(): Promise<ServerMachine[]>;
  /** The machine with this id or name (names compared without case), ready to work on. Throws an error in words. */
  resolve(nameOrId: string): Promise<ServerMachineTarget>;
  /**
   * Save a new machine from checked fields (`normalizeConnection`); throws an error in words. With
   * `passwordFromChat`, the password the host took out of that chat's last message (never seen by the
   * model) is put in the keyring for it; `savedPassword` says whether there was one.
   */
  save(input: unknown, options?: { passwordFromChat?: string }): Promise<ServerMachine & { savedPassword?: boolean }>;
  /** Whether FlexCrew can reach it without a password prompt. */
  test(id: string): Promise<{ ok: true } | { ok: false; reason: string }>;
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
