import { syncBuiltinESMExports } from 'node:module';
import workerThreads from 'node:worker_threads';
import type { Replace } from './boundary/context.js';
import { blocked } from './boundary/context.js';
import { guardTcp } from './boundary/tcp.js';
import { guardDns } from './boundary/dns.js';
import { guardUdp } from './boundary/udp.js';
import { guardProcesses } from './boundary/process.js';
import { privacyConfiguration } from './runtime.js';

export { withPrivateBrowserNetwork, withPrivateNativeRuntime, withPrivateWebNetwork } from './boundary/context.js';

let activeRestore: (() => void) | null = null;

function guardWorkers(replace: Replace): void {
  const OriginalWorker = workerThreads.Worker;
  const GuardedWorker = new Proxy(OriginalWorker, {
    construct(target, args: ConstructorParameters<typeof workerThreads.Worker>, newTarget) {
      if (privacyConfiguration().privateMode) {
        const options = args[1];
        if (options && options.eval) {
          throw blocked();
        }
      }
      return Reflect.construct(target, args, newTarget);
    },
  });
  replace(workerThreads, 'Worker', GuardedWorker);
}

/**
 * Defense in depth for SDKs and tools using Node TCP, UDP, DNS, workers, or subprocesses.
 * Idempotent: installing while already active returns the existing restore handle.
 *
 * @returns A function that puts every replaced builtin back
 */
export function installPrivateNodeBoundary(): () => void {
  if (activeRestore) return activeRestore;
  const restore: Array<() => void> = [];
  const replace: Replace = (target, key, replacement) => {
    const original = target[key];
    target[key] = replacement;
    restore.push(() => { target[key] = original; });
  };
  guardTcp(replace);
  guardDns(replace);
  guardUdp(replace);
  guardProcesses(replace);
  guardWorkers(replace);
  syncBuiltinESMExports();
  let restored = false;
  const undoAll = () => {
    if (restored) return;
    restored = true;
    activeRestore = null;
    restore.reverse().forEach(undo => undo());
    syncBuiltinESMExports();
  };
  activeRestore = undoAll;
  return undoAll;
}
