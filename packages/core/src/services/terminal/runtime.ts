import { randomUUID } from 'node:crypto';
import { TerminalManager } from './TerminalManager.js';
import { pipeProcessFactory } from './adapters/pipeProcess.js';
import { createVmProcessFactory } from './adapters/vmProcess.js';
import { getVmBridge } from '../bridge/vmBridge.js';
import { withToolCancellation } from '../agent/interrupt.js';
import { terminalEnvironment } from './terminalEnvironment.js';
import type { TerminalProcessFactory } from './ports.js';

/**
 * Composition root for the user's terminal: the one place that picks the process adapter. The host
 * (run from chat, chat delete, quit) and the `read_terminal` tool share this manager.
 */
let manager: TerminalManager | null = null;
let shellFactory: TerminalProcessFactory | undefined;

/**
 * Give host tabs a real interactive shell (a pty). A host that has one (the desktop's `node-pty`
 * adapter) calls this before the terminal is first used; without it tabs run over pipes.
 */
export function configureTerminalShells(factory: TerminalProcessFactory | undefined): void {
  shellFactory = factory;
}
let exitHookInstalled = false;

export function getTerminalManager(): TerminalManager {
  if (!manager) {
    manager = new TerminalManager({
      processes: pipeProcessFactory,
      shells: shellFactory,
      // The same protected VM command path the Cowork agent uses: workspace share, no network.
      vmProcesses: createVmProcessFactory((command, cwd, timeoutSec, signal) => {
        const bridge = getVmBridge();
        if (!bridge?.runProtectedCommand) throw new Error('The VM is not available on this computer.');
        return withToolCancellation(signal, () => bridge.runProtectedCommand!(command, cwd, timeoutSec));
      }),
      environment: () => terminalEnvironment(),
      newId: () => randomUUID(),
    });
    if (!exitHookInstalled) {
      exitHookInstalled = true;
      // Last line of defence: a command the user started must not outlive FlexCrew.
      process.once('exit', () => manager?.shutdown());
    }
  }
  return manager;
}

/** The manager only if a terminal was ever used; reading never creates one. */
export function existingTerminalManager(): TerminalManager | null {
  return manager;
}

/** Replace the manager (tests inject one built on fakes). Pass null to restore the default. */
export function setTerminalManager(next: TerminalManager | null): void {
  manager = next;
}

/** Kill a chat's terminal tabs, if it has any. */
export function closeTerminalsForOwner(owner: string): void {
  manager?.closeOwner(owner);
}

/** Kill every terminal now, for host quit handlers. */
export function shutdownTerminals(): void {
  manager?.shutdown();
}
