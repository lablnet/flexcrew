import { syncBuiltinESMExports } from 'node:module';
import type { Replace } from './boundary/context.js';
import { guardTcp } from './boundary/tcp.js';
import { guardDns } from './boundary/dns.js';
import { guardUdp } from './boundary/udp.js';
import { guardProcesses } from './boundary/process.js';

export { withPrivateBrowserNetwork, withPrivateNativeRuntime, withPrivateWebNetwork } from './boundary/context.js';

/**
 * Defense in depth for SDKs and tools using Node TCP, UDP, DNS or subprocesses. Installed once,
 * before desktop work starts. URL-level/model checks are still required above this boundary.
 * Each channel lives in its own file under `boundary/`; this only installs them and restores them.
 *
 * @returns A function that puts every replaced builtin back
 */
export function installPrivateNodeBoundary(): () => void {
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
  syncBuiltinESMExports();
  return () => { restore.reverse().forEach(undo => undo()); syncBuiltinESMExports(); };
}
