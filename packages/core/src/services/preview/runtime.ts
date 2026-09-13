import { DevServerManager, type PreviewInfo } from './DevServerManager.js';
import { nodeDevServerLauncher, nodePreviewPorts, systemPreviewClock } from './adapters/nodePreviewHost.js';

/** Composition root for dev-server previews: the one place that picks the adapters. */
let manager: DevServerManager | null = null;
let exitHookInstalled = false;

export function getDevServerManager(): DevServerManager {
  if (!manager) {
    manager = new DevServerManager({ launcher: nodeDevServerLauncher, ports: nodePreviewPorts, clock: systemPreviewClock });
    if (!exitHookInstalled) {
      exitHookInstalled = true;
      // A dev server must never outlive FlexCrew.
      process.once('exit', () => manager?.shutdownSync());
    }
  }
  return manager;
}

/** Replace the manager (tests). Pass null to restore the default. */
export function setDevServerManager(next: DevServerManager | null): void {
  manager = next;
}

/** Stop a chat's dev servers if any were ever started. */
export function closeDevServersForOwner(owner: string): void {
  manager?.closeOwner(owner);
}

/** Stop every dev server now. Synchronous, for host quit handlers. */
export function shutdownDevServers(): void {
  manager?.shutdownSync();
}

/** A chat's dev servers; never creates the manager just to answer "none". */
export function devServersOf(owner: string): PreviewInfo[] {
  return manager?.list(owner) ?? [];
}
