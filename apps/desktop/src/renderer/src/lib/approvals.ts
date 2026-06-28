/*
 * Renderer view of the shared approval policy. The rules live in core (`services/agent/approvalPolicy.ts`,
 * plus the Crew-only rules in `services/voice/approvalPolicy.ts`) so the agent, the main window, the
 * call view and the Desktop Crew agree.
 */
export { approvalTypeLabel, canAlwaysAllow } from '@flexcrew/core/services/agent/approvalPolicy.js';
export { canAnswerFromCrew } from '@flexcrew/core/services/voice/approvalPolicy.js';

/** Button label for the persistent choice; desktop control remembers the target app. */
export function alwaysAllowLabel(type: string): string {
  return type === 'desktop_control' ? 'Always allow app' : 'Always allow';
}
