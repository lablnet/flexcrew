import type { ApprovalType } from '../../types/core.js';

/**
 * Approval-surface policy shared by every FlexCrew UI that answers tool approvals.
 *
 * Single source of truth for which approval kinds may be remembered ("Always allow") and which may
 * be answered from the floating Desktop Crew instead of the full approval dialog in the main window.
 * Everything here fails closed: an approval type this module does not recognise is treated as the
 * most sensitive kind.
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
] as const;

// Fails to compile if `ApprovalType` gains a member that is missing from the list above.
type MissingApprovalTypes = Exclude<ApprovalType, (typeof KNOWN_APPROVAL_TYPES)[number]>;
const _exhaustive: [MissingApprovalTypes] extends [never] ? true : never = true;
void _exhaustive;

const KNOWN_SET: ReadonlySet<string> = new Set(KNOWN_APPROVAL_TYPES);

/**
 * Approvals that must be confirmed every time, in the full approval dialog: network access from the
 * VM, connected-app actions and access to paths outside the workspace. They are never remembered as
 * "always allow" and never answerable from the Desktop Crew.
 */
export const SENSITIVE_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'skill_network',
  'integration_action',
  'filesystem_access',
]);

/**
 * High-impact approvals that may be remembered but still deserve the full dialog rather than a small
 * floating bubble: deleting files is irreversible and desktop control drives other applications.
 * (Both are also the kinds Act mode never auto-approves.)
 */
export const MAIN_WINDOW_ONLY_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'file_delete',
  'desktop_control',
]);

/**
 * Minimum time an approval must have been shown before the Desktop Crew may answer it. The Crew
 * floats above other apps, so this guards against a click meant for something else landing on a
 * button that has just appeared under the cursor.
 */
export const CREW_APPROVAL_ARM_DELAY_MS = 750;

/** Choices the Desktop Crew may send; "always" is reserved for the main window. */
export type CrewApprovalChoice = 'once' | 'deny';

/** Whether `type` is an approval kind core actually raises. */
export function isKnownApprovalType(type: unknown): type is ApprovalType {
  return typeof type === 'string' && KNOWN_SET.has(type);
}

/** Whether an approval of this type may offer a persistent "Always allow" choice (unknown → no). */
export function canAlwaysAllow(type: string): boolean {
  return isKnownApprovalType(type) && !SENSITIVE_APPROVAL_TYPES.has(type);
}

/**
 * Whether an approval of this type may be answered (allow once / deny) from the Desktop Crew.
 * Only known, non-sensitive, non-high-impact kinds qualify; unknown types are refused.
 */
export function canAnswerFromCrew(type: string): boolean {
  return (
    isKnownApprovalType(type) &&
    !SENSITIVE_APPROVAL_TYPES.has(type) &&
    !MAIN_WINDOW_ONLY_APPROVAL_TYPES.has(type)
  );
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
    default:
      return 'Action';
  }
}
