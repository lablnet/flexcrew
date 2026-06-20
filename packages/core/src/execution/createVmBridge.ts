import type { VmBridge } from '../types/bridge.js';
import { nativeVmStatus, runInNativeVm } from './nativeVmExecutor.js';
import { createNativeHypermachineBridge } from './hypermachine/HypermachineBridge.js';

/** Resolve the selected provider on every operation so saved settings apply without stale capabilities. */
export function createConfiguredVmBridge(): VmBridge {
  const native = createNativeHypermachineBridge();
  const isNative = () => nativeVmStatus().backend === 'hypermachine';
  const requireNative = () => {
    if (!isNative()) throw new Error('Skill scripts require a verified native VM with controlled mounts. Container providers support general commands only.');
    return native;
  };
  const run: VmBridge['runCommand'] = async (command, cwd, timeoutSec, options) => {
    if (isNative()) return native.runCommand(command, cwd, timeoutSec, options);
    return runInNativeVm(command, { cwd, timeout: timeoutSec, tier: 'vm', network: options?.network === true });
  };
  return {
    get isolation() { return isNative() ? 'native-vm' : 'container'; },
    get networkIsolation() { return isNative() ? native.networkIsolation : undefined; },
    cancelCommands: () => native.cancelCommands?.(),
    async isAvailable() { return isNative() ? native.isAvailable() : nativeVmStatus().ready; },
    async getStatus() { return isNative() ? native.getStatus() : nativeVmStatus(); },
    async getSkillStatus() {
      return isNative() ? native.getSkillStatus!() : { ready: false, message: 'Skill scripts require a verified native VM; Docker and Lima container providers support general commands only.' };
    },
    withSkillWorkspace: (workspace, skill, action) => requireNative().withSkillWorkspace!(workspace, skill, action),
    withSkillDiagnostics: action => requireNative().withSkillDiagnostics!(action),
    async runProtectedCommand(command, cwd, timeoutSec, options) {
      if (isNative()) return native.runProtectedCommand!(command, cwd, timeoutSec, options);
      return run(command, cwd, timeoutSec, options);
    },
    runCommand: run,
  };
}

