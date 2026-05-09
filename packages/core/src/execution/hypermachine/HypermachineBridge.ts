import { VmBridge } from '../../types/bridge.js';
import { getHypermachine, HypermachineManager } from '../hypermachine/HypermachineManager.js';

/**
 * Creates a VmBridge powered by the zero-dependency native OS hypervisor (Hypermachine).
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createNativeHypermachineBridge(customManager?: HypermachineManager): VmBridge {
  const hypermachine = customManager ?? getHypermachine();

  return {
    async isAvailable(): Promise<boolean> {
      return hypermachine.isAvailable();
    },

    async getStatus(): Promise<{ ready: boolean; message: string }> {
      const available = hypermachine.isAvailable();
      if (!available) {
        return {
          ready: false,
          message: `Native hypervisor not available on ${process.platform}`,
        };
      }
      const health = hypermachine.getStatus();
      return {
        ready: health.state === 'running' || health.state === 'stopped',
        message: `Native hypervisor ready (${health.backend})`,
      };
    },

    async runCommand(command: string, cwd: string, timeoutSec: number): Promise<{ exitCode: number; stdout: string; stderr: string }> {
      const res = await hypermachine.run({
        cmd: command,
        cwd,
        timeoutSec,
      });

      return {
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
      };
    },
  };
}
