/**
 * Pluggable bridge for VM command execution (desktop injects a native implementation).
 */
import { VmBridge } from '../../types/bridge.js';
import { currentAgentScope } from '../../agent/scope.js';

export type { VmBridge } from '../../types/bridge.js';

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
  const scoped = currentAgentScope()?.bridges.vm;
  return scoped !== undefined ? scoped : bridge;
}