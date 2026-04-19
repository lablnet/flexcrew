/**
 * Desktop VM bridge: exposes native VM execution to @agentbuild/core.
 */
import type { VmBridge } from '@agentbuild/core/services/vmBridge.js';
import {
  detectNativeVmBackend,
  nativeVmStatus,
  runInNativeVm,
} from '@agentbuild/core/execution/nativeVmExecutor.js';

/**
 * Create a VmBridge backed by native Lima/WSL2/Docker executors.
 *
 * @returns VmBridge implementation for core injection
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createVmBridge(): VmBridge {
  return {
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