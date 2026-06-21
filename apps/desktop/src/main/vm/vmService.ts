import { nativeVmStatus } from '@flexcrew/core/execution/nativeVmExecutor.js';
export { createConfiguredVmBridge as createVmBridge } from '@flexcrew/core/execution/createVmBridge.js';

export function checkVmReadiness(): { ready: boolean; message: string; backend?: string } {
  return nativeVmStatus();
}
