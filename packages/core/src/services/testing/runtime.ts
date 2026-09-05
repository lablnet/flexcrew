import { pipeProcessFactory } from '../terminal/adapters/pipeProcess.js';
import { terminalEnvironment } from '../terminal/terminalEnvironment.js';
import type { RemoteConnection, SshOptionsSource } from '../remote/connection.js';
import { createRemoteProcessFactory } from './adapters/remoteProcess.js';
import { TestRunManager } from './testRunManager.js';

let manager: TestRunManager | null = null;
const remoteManagers = new Map<string, TestRunManager>();

/** Composition root for user-started test runs: the one place that picks the process adapter. */
export function getTestRunManager(): TestRunManager {
  manager ??= new TestRunManager({
    processes: pipeProcessFactory,
    environment: () => terminalEnvironment(),
    now: () => Date.now(),
    setTimer: (action, ms) => {
      const handle = setTimeout(action, ms);
      handle.unref();
      return () => clearTimeout(handle);
    },
  });
  return manager;
}

/** The test runs of chats on one saved machine; created on first use. */
export function getRemoteTestRunManager(connection: RemoteConnection, ssh: SshOptionsSource = {}): TestRunManager {
  // Keyed by where it goes, not only by id: a machine edited to another address must not reuse the old one's manager.
  const key = JSON.stringify([connection.id, connection.kind, connection.host, connection.port ?? null, connection.user ?? null, connection.jumpHost ?? null]);
  let existing = remoteManagers.get(key);
  if (!existing) {
    existing = new TestRunManager({
      processes: createRemoteProcessFactory(connection, ssh),
      // The machine has its own environment; ssh takes what it needs itself.
      environment: () => ({}),
      posixShell: true,
      now: () => Date.now(),
      setTimer: (action, ms) => {
        const handle = setTimeout(action, ms);
        handle.unref();
        return () => clearTimeout(handle);
      },
    });
    remoteManagers.set(key, existing);
  }
  return existing;
}

// A test process must not outlive the app: ending this process ends the runs.
process.once('exit', () => { shutdownTestRuns(); });

/** Stop and forget a chat's test run (chat deleted). */
export function closeTestRunsForOwner(owner: string): void {
  manager?.closeOwner(owner);
  for (const remote of remoteManagers.values()) remote.closeOwner(owner);
}

/** Stop every test run (app quit). */
export function shutdownTestRuns(): void {
  manager?.shutdown();
  manager = null;
  for (const remote of remoteManagers.values()) remote.shutdown();
  remoteManagers.clear();
}
