import type { ApprovalType } from '../../types/core.js';
import type { PermissionMode } from '../../types/agent.js';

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
  'start_session',
  'server_change',
] as const;

// Fails to compile if `ApprovalType` gains a member that is missing from the list above.
type MissingApprovalTypes = Exclude<ApprovalType, (typeof KNOWN_APPROVAL_TYPES)[number]>;
const _exhaustive: [MissingApprovalTypes] extends [never] ? true : never = true;
void _exhaustive;

const KNOWN_SET: ReadonlySet<string> = new Set(KNOWN_APPROVAL_TYPES);

/**
 * Approvals that must be confirmed every time, in the full approval dialog: network access from the
 * VM, connected-app actions, access to paths outside the workspace, and launching or attaching to
 * an app for `app_control` (the user must see the exact command and environment each time),
 * starting the background browser or pointing it at a local address (`web_browser`), and a change
 * on a server (`server_change`: a service, a package, a config file or a log watch on a machine
 * other people may depend on). They
 * are never remembered as "always allow", never auto-approved (Act mode, permissions.json,
 * subagents) and never answerable from the Desktop Crew.
 */
export const SENSITIVE_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'skill_network',
  'integration_action',
  'filesystem_access',
  'app_control',
  'web_browser',
  'server_change',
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

/** Every permission mode, in the order menus show them. */
export const PERMISSION_MODES: readonly PermissionMode[] = ['ask', 'accept-edits', 'plan', 'auto', 'act'] as const;

/** A stored or received value as a permission mode; anything unknown is the safest mode, `ask`. */
export function normalizePermissionMode(value: unknown): PermissionMode {
  return PERMISSION_MODES.includes(value as PermissionMode) ? (value as PermissionMode) : 'ask';
}

/** File changes Accept-edits mode approves on its own. Deleting is not among them. */
export const ACCEPT_EDITS_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'file_write',
  'file_edit',
  'dir_create',
  'path_move',
]);

/** What Plan mode blocks outright: every change to files, every shell command and every change on a server. */
export const PLAN_BLOCKED_APPROVAL_TYPES: ReadonlySet<ApprovalType> = new Set<ApprovalType>([
  'shell',
  'server_change',
  'file_write',
  'file_edit',
  'file_delete',
  'dir_create',
  'path_move',
]);

/** Told to the agent when Plan mode blocks an action. */
export const PLAN_MODE_DENIAL =
  'Plan mode is on: files cannot be changed and commands cannot be run. Finish reading, then call present_plan with your plan and wait for the user to approve it.';

/** `classify`: Auto mode decides this command with `autoClassifier.ts`; it asks unless that allows. */
export type ModeDecision = 'allow' | 'ask' | 'block' | 'classify';

/**
 * What a permission mode does with an approval request. The single rule for all modes:
 * - `plan` blocks file changes, commands and server changes (before anything else, so a sensitive
 *   kind it blocks is blocked, not asked);
 * - sensitive kinds, and any kind core does not know, ask in every mode;
 * - `accept-edits` allows the four edit kinds;
 * - `auto` allows the four edit kinds and has shell commands classified; everything else asks;
 * - `act` allows everything Act mode may skip (`actModeMustAsk`);
 * - everything else asks.
 * An unknown mode behaves like `ask`.
 */
export function permissionModeDecision(mode: PermissionMode | undefined, type: string): ModeDecision {
  if (mode === 'plan' && isKnownApprovalType(type) && PLAN_BLOCKED_APPROVAL_TYPES.has(type)) return 'block';
  if (!isKnownApprovalType(type) || SENSITIVE_APPROVAL_TYPES.has(type)) return 'ask';
  switch (mode) {
    case 'plan':
      return 'ask';
    case 'accept-edits':
      return ACCEPT_EDITS_APPROVAL_TYPES.has(type) ? 'allow' : 'ask';
    case 'auto':
      if (ACCEPT_EDITS_APPROVAL_TYPES.has(type)) return 'allow';
      return type === 'shell' ? 'classify' : 'ask';
    case 'act':
      return actModeMustAsk(type) ? 'ask' : 'allow';
    default:
      return 'ask';
  }
}

/**
 * The mode an agent's approvals follow. A Server chat or helper works on a machine other people may
 * depend on, so Act, Auto and Accept-edits count as Ask there (Plan still blocks); every other role
 * keeps its mode. `docs/server-agent.md`.
 */
export function effectivePermissionMode(role: string | undefined, mode: PermissionMode | undefined): PermissionMode | undefined {
  if (role !== 'server') return mode;
  return mode === 'plan' ? 'plan' : 'ask';
}

/** Short name of a mode for menus and messages. */
export function permissionModeLabel(mode: PermissionMode): string {
  switch (mode) {
    case 'accept-edits':
      return 'Accept edits';
    case 'plan':
      return 'Plan';
    case 'auto':
      return 'Auto';
    case 'act':
      return 'Act';
    default:
      return 'Ask';
  }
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
    case 'start_session':
      return 'Start a nested chat';
    case 'server_change':
      return 'Change on a server';
    default:
      return 'Action';
  }
}
