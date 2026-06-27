/**
 * Approval kinds that must be confirmed every time. Network access from the VM, connected-app
 * actions and access to paths outside the workspace are never remembered as "always allow".
 */
const ALWAYS_CONFIRM_TYPES: ReadonlySet<string> = new Set(['skill_network', 'integration_action', 'filesystem_access']);

/** Whether an approval of this type may offer a persistent "Always allow" choice. */
export function canAlwaysAllow(type: string): boolean {
  return !ALWAYS_CONFIRM_TYPES.has(type);
}

/** Button label for the persistent choice; desktop control remembers the target app. */
export function alwaysAllowLabel(type: string): string {
  return type === 'desktop_control' ? 'Always allow app' : 'Always allow';
}
