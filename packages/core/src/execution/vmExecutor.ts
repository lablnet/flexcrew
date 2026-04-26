/**
 * VM-tier command execution via injected bridge or native backends.
 */
import { getVmBridge } from '../services/bridge/vmBridge.js';
import { runInNativeVm } from './nativeVmExecutor.js';
import { CommandResult, CommandRunOptions } from '../types/execution.js';

/**
 * Run a command in an isolated VM (desktop bridge first, then native fallback).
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
  if (bridge) {
    const available = await bridge.isAvailable();
    if (available) {
      const result = await bridge.runCommand(command, opts.cwd, opts.timeout);
      return { ...result, tier: 'vm' };
    }
  }

  const native = runInNativeVm(command, opts);
  if (native.tier !== 'vm-unavailable') {
    return native;
  }

  return {
    exitCode: 1,
    stdout: '',
    stderr: '[VM UNAVAILABLE] Cowork shell requires VM or Docker. Start Docker or use Build mode.',
    tier: 'vm-unavailable',
  };
}
