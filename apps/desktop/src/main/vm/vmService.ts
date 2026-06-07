import type { VmBridge } from '@flexcrew/core/types/bridge.js';
import {
  detectNativeVmBackend,
  nativeVmStatus,
  runInNativeVm,
} from '@flexcrew/core/execution/nativeVmExecutor.js';
import { createNativeHypermachineBridge } from '@flexcrew/core/execution/hypermachine/HypermachineBridge.js';
import { getHypermachine } from '@flexcrew/core/execution/hypermachine/HypermachineManager.js';

/**
 * Create a VmBridge backed by zero-dependency native hypervisors (Hypermachine)
 * with automatic fallback to Lima/WSL2/Docker.
 *
 * @returns VmBridge implementation for core injection
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createVmBridge(): VmBridge {
  const hypermachine = getHypermachine();
  if (hypermachine.isAvailable()) {
    return createNativeHypermachineBridge(hypermachine);
  }

  return {
    isolation: ['lima', 'wsl2'].includes(detectNativeVmBackend()) ? 'native-vm' : 'container',
    async isAvailable(): Promise<boolean> {
      return nativeVmStatus().ready;
    },

    async getStatus() {
      const s = nativeVmStatus();
      return { ready: s.ready, message: s.message };
    },

    async runCommand(command: string, cwd: string, timeoutSec: number) {
      const result = runInNativeVm(command, { cwd, timeout: timeoutSec, tier: 'vm' });
      return {
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
      };
    },
  };
}

/**
 * Check VM readiness for Cowork shell execution in the desktop app.
 *
 * @returns Readiness flag, message, and detected backend
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function checkVmReadiness(): { ready: boolean; message: string; backend?: string } {
  const s = nativeVmStatus();
  return { ready: s.ready, message: s.message, backend: detectNativeVmBackend() };
}
