import { pipeProcessFactory } from '../terminal/adapters/pipeProcess.js';
import { terminalEnvironment } from '../terminal/terminalEnvironment.js';
import { TestRunManager } from './testRunManager.js';

let manager: TestRunManager | null = null;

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

/** Stop and forget a chat's test run (chat deleted). */
export function closeTestRunsForOwner(owner: string): void {
  manager?.closeOwner(owner);
}

/** Stop every test run (app quit). */
export function shutdownTestRuns(): void {
  manager?.shutdown();
  manager = null;
}
