import { getVmBridge } from '../bridge/vmBridge.js';
import type { CommandResult } from '../../types/execution.js';
import { shellQuote } from '../../utils/shellQuote.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { SkillWorkspaceScope, VmBridge } from '../../types/bridge.js';

const activeBridge = new AsyncLocalStorage<VmBridge>();

/** Require mounts and hold the same bridge/VM lease across dependency probing and execution. */
export const withSkillVmWorkspace: SkillWorkspaceScope = async (workspaceRoot, skillRoot, action) => {
  const bridge = getVmBridge();
  if (bridge?.isolation !== 'native-vm' || !bridge.withSkillWorkspace) {
    throw new Error('Skill execution requires a native VM bridge with explicit workspace and skill mounts.');
  }
  const status = await bridge.getStatus();
  if (!status.ready) throw new Error(status.message);
  return bridge.withSkillWorkspace(workspaceRoot, skillRoot, paths => activeBridge.run(bridge, () => action(paths)));
};

/** Skill execution has no Docker/native-host fallback. Missing isolation fails closed. */
export async function runSkillInVm(command: string, cwd: string, timeout: number, network = false): Promise<CommandResult> {
  const bridge = activeBridge.getStore() ?? getVmBridge();
  if (bridge?.isolation !== 'native-vm') {
    return { exitCode: 1, stdout: '', stderr: 'Skill scripts require a verified native VM bridge; host and Docker fallbacks are disabled.', tier: 'vm-unavailable' };
  }
  // A fresh guest network namespace has no external interfaces. If unshare is
  // unavailable/not permitted, the command fails rather than using the guest network.
  const isolated = network ? command : `unshare --net -- sh -c ${shellQuote(command)}`;
  try {
    if (!(await bridge.isAvailable())) throw new Error('The native VM bridge is unavailable.');
    return { ...await bridge.runCommand(isolated, cwd, timeout), tier: 'vm' };
  } catch (error) {
    return { exitCode: 1, stdout: '', stderr: error instanceof Error ? error.message : String(error), tier: 'vm-unavailable' };
  }
}
