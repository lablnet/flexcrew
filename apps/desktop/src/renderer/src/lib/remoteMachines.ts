import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';

/** Where a saved machine is, as shown under its name: `WSL · Ubuntu` or `deploy@web.example.com:2222`. */
export function machineAddress(machine: Pick<RemoteConnection, 'kind' | 'host' | 'user' | 'port'>): string {
  if (machine.kind === 'wsl') return `WSL · ${machine.host}`;
  return `${machine.user ? `${machine.user}@` : ''}${machine.host}${machine.port ? `:${machine.port}` : ''}`;
}
