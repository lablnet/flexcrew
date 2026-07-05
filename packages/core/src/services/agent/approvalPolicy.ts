import type { ApprovalType } from '../../types/core.js';

/**
 * Approval policy: the single source of truth for which approval kinds exist and how carefully each
 * must be handled. Used by the approval request path (`approval.ts`), remembered choices
 * (`approvalChoice.ts`), the desktop Act mode, the approval dialogs and the Desktop Crew
 * (`services/voice/approvalPolicy.ts`). Everything fails closed: an unknown approval type is
 * treated as the most sensitive kind.
 */

/** Every approval kind core can raise. The compile-time check below keeps it in sync with `ApprovalType`. */
export const KNOWN_APPROVAL_TYPES: readonly ApprovalType[] = [
  'shell',
  'file_write',
  'file_edit',
  'file_delete',
  'dir_create',
  'path_move',
  'agent_handoff',
  'skill_network',
  'integration_action',
  'filesystem_access',
  'desktop_control',
  'app_control',
  'web_browser',
] as const;

// Fails to compile if `ApprovalType` gains a member that is missing from the list above.
type MissingApprovalTypes = Exclude<ApprovalType, (typeof KNOWN_APPROVAL_TYPES)[number]>;
const _exhaustive: [MissingApprovalTypes] extends [never] ? true : never = true;
void _exhaustive;

const KNOWN_SET: ReadonlySet<string> = new Set(KNOWN_APPROVAL_TYPES);

/**
 * Approvals that must be confirmed every time, in the full approval dialog: network access from the
 * VM, connected-app actions, access to paths outside the workspace, and launching or attaching to
 * an app for `app_control` (the user must see the exact command and environment each time), and
 * starting the background browser or pointing it at a local address (`web_browser`). They
 * are never remembered as "always allow", never auto-approved (Act mode, permissions.json,
 * subagents) and never answerable from the Desktop Crew.
 */
export const SENSITIVE_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'skill_network',
  'integration_action',
  'filesystem_access',
  'app_control',
  'web_browser',
]);

/**
 * High-impact approvals: deleting files is irreversible and desktop control drives other
 * applications. They may be remembered, but Act mode still asks and the Desktop Crew can't answer them.
 */
export const HIGH_IMPACT_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'file_delete',
  'desktop_control',
]);

/**
 * Approvals that always need a human decision: auto-approve flags and helper agents (subagents) never
 * approve them. Sensitive kinds plus desktop control, which "always allow" remembers per app.
 */
export const EXPLICIT_DECISION_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  ...SENSITIVE_APPROVAL_TYPES,
  'desktop_control',
]);

/** Whether `type` is an approval kind core actually raises. */
export function isKnownApprovalType(type: unknown): type is ApprovalType {
  return typeof type === 'string' && KNOWN_SET.has(type);
}

/** Whether an approval of this type may offer a persistent "Always allow" choice (unknown → no). */
export function canAlwaysAllow(type: string): boolean {
  return isKnownApprovalType(type) && !SENSITIVE_APPROVAL_TYPES.has(type);
}

/** Whether this approval must be decided by a person, never by auto-approval (unknown → yes). */
export function requiresExplicitDecision(type: string): boolean {
  return !isKnownApprovalType(type) || EXPLICIT_DECISION_APPROVAL_TYPES.has(type);
}

/** Whether Act mode ("act without asking") must still ask for this approval (unknown → yes). */
export function actModeMustAsk(type: string): boolean {
  return !isKnownApprovalType(type) || SENSITIVE_APPROVAL_TYPES.has(type) || HIGH_IMPACT_APPROVAL_TYPES.has(type);
}

/** Plain-language name of an approval kind for dialogs and the Desktop Crew. */
export function approvalTypeLabel(type: string): string {
  switch (type) {
    case 'agent_handoff':
      return 'Agent delegation / handoff';
    case 'skill_network':
      return 'VM internet access';
    case 'integration_action':
      return 'Connected app action';
    case 'filesystem_access':
      return 'Additional file access';
    case 'shell':
      return 'Shell command';
    case 'file_write':
      return 'Create / overwrite file';
    case 'file_edit':
      return 'Edit file';
    case 'file_delete':
      return 'Delete file';
    case 'dir_create':
      return 'Folder access';
    case 'path_move':
      return 'Move path';
    case 'desktop_control':
      return 'Desktop App Control';
    case 'app_control':
      return 'Launch and test app';
    case 'web_browser':
      return 'Background browser';
    default:
      return 'Action';
  }
}
