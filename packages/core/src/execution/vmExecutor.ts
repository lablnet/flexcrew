/**
 * VM-tier general command execution through a protected workspace adapter.
 */
import { getVmBridge } from '../services/bridge/vmBridge.js';

import { CommandResult, CommandRunOptions } from '../types/execution.js';

/**
 * Run a command only when the VM adapter enforces private workspace masks.
 *
 * @param command Shell command to execute
 * @param opts Working directory, timeout, and tier label
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result from VM or vm-unavailable error
 */
export async function runInVm(command: string, opts: CommandRunOptions): Promise<CommandResult> {
  const bridge = getVmBridge();
  if (bridge?.runProtectedCommand && await bridge.isAvailable()) {
    return { ...await bridge.runProtectedCommand(command, opts.cwd, opts.timeout, { network: opts.network === true }), tier: 'vm' };
  }
  return {
    exitCode: 1, stdout: '',
    stderr: '[VM UNAVAILABLE] General commands require a VM adapter with protected workspace mounts. Unverified VM fallbacks are disabled.',
    tier: 'vm-unavailable',
  };
}
