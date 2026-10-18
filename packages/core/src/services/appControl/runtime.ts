import { AppControlManager } from './AppControlManager.js';
import { assertPrivateCapability } from '../privacy/runtime.js';
import { nodeDebugPorts, nodeProfileStore, systemClock } from './adapters/nodeHost.js';
import { nodeProcessLauncher } from './adapters/nodeProcessLauncher.js';
import { playwrightCdpConnector } from './adapters/playwrightCdpConnector.js';

/**
 * Composition root for app control: the one place that picks the adapters. The agent tool and the
 * hosts (desktop Stop / chat delete / quit) share this manager so they see the same sessions.
 */
let manager: AppControlManager | null = null;
let exitHookInstalled = false;

/** The process-wide manager, created with the Playwright and Node adapters on first use. */
export function getAppControlManager(): AppControlManager {
  assertPrivateCapability('Controlling external applications');
  if (!manager) {
    manager = new AppControlManager({
      connector: playwrightCdpConnector,
      launcher: nodeProcessLauncher,
      ports: nodeDebugPorts,
      profiles: nodeProfileStore,
      clock: systemClock,
    });
    if (!exitHookInstalled) {
      exitHookInstalled = true;
      // Last line of defence: a launched app must never outlive FlexCrew (CLI exit, crash handler).
      process.once('exit', () => manager?.shutdownSync());
    }
  }
  return manager;
}

/** Replace the manager (tests inject one built on fakes). Pass null to restore the default. */
export function setAppControlManager(next: AppControlManager | null): void {
  manager = next;
}

/** Close a chat's apps if any were ever started; never creates the manager just to do nothing. */
export async function closeAppControlForOwner(owner: string): Promise<void> {
  await manager?.closeOwner(owner, 'stopped');
}

/** Kill every controlled app now. Synchronous, for host quit handlers. */
export function shutdownAppControl(): void {
  manager?.shutdownSync();
}
