/**
 * Pluggable bridge for VM command execution (desktop injects a native implementation).
 */

/**
 * Contract for running commands inside an isolated VM from the desktop host.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface VmBridge {
  isAvailable(): Promise<boolean>;
  runCommand(
    command: string,
    cwd: string,
    timeoutSec: number
  ): Promise<{ exitCode: number; stdout: string; stderr: string }>;
  getStatus(): Promise<{ ready: boolean; message: string }>;
}

let bridge: VmBridge | null = null;

/**
 * Register the active VM bridge implementation.
 *
 * @param next Bridge instance, or null to clear
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function setVmBridge(next: VmBridge | null): void {
  bridge = next;
}

/**
 * Get the currently registered VM bridge, if any.
 *
 * @returns VM bridge or null
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getVmBridge(): VmBridge | null {
  return bridge;
}
