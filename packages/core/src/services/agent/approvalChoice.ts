import { isIntegrationConfig } from '../connectors/agentPolicy.js';
import { allowDesktopAppAlways } from '../desktopControl/appPermissionsStore.js';
import { AgentConfig, ApprovalChoice, ApprovalType } from '../../types/core.js';
import { ApprovalSessionState } from '../../types/approval_session.js';
import { loadPermissionRules, savePermissionRules } from './permissionRules.js';
import { requiresExplicitDecision } from './approvalPolicy.js';

export type { ApprovalSessionState } from '../../types/approval_session.js';

export function createApprovalSessionState(): ApprovalSessionState {
  return { autoApproveShell: false, autoApproveEdits: false };
}

export function shouldAutoApprove(
  type: ApprovalType,
  config: AgentConfig,
  session: ApprovalSessionState
): boolean {
  if (requiresExplicitDecision(type) || isIntegrationConfig(config)) return false;
  // A Server chat or helper acts on a machine other people may depend on: nothing there is approved by a flag.
  if (config.role === 'server') return false;
  if (config.isSubagent) {
    return true;
  }
  if (type === 'shell') {
    return Boolean(config.autoApproveShell || session.autoApproveShell);
  }
  return Boolean(config.autoApproveEdits || session.autoApproveEdits);
}

function extractShellPattern(details: string): string | null {
  const trimmed = details.trim();
  if (!trimmed) return null;
  const firstLine = trimmed.split('\n')[0]?.trim();
  return firstLine || trimmed;
}

function persistAlwaysAllow(projectRoot: string, type: ApprovalType, details: string): void {
  const rules = loadPermissionRules(projectRoot);

  if (type === 'shell') {
    const pattern = extractShellPattern(details);
    const existing = rules.allow?.shell;
    if (existing === true) return;

    const patterns = Array.isArray(existing) ? [...existing] : [];
    if (pattern && !patterns.includes(pattern)) {
      patterns.push(pattern);
    }
    rules.allow = { ...rules.allow, shell: patterns.length > 0 ? patterns : true };
  } else {
    rules.allow = { ...rules.allow, [type]: true };
  }

  savePermissionRules(projectRoot, rules);
}

/**
 * Apply user approval choice (once / always / deny).
 * "Always" updates in-memory session flags and persists to permissions.json.
 */
export function applyApprovalChoice(
  choice: ApprovalChoice,
  type: ApprovalType,
  details: string,
  config: AgentConfig,
  session: ApprovalSessionState,
  projectRoot?: string
): [boolean, string, boolean] {
  const approved = choice !== 'deny';
  if (approved && choice === 'always' && type === 'desktop_control') {
    const idMatch = /^App ID:\s*(.+)$/m.exec(details);
    const nameMatch = /^App:\s*(.+)$/m.exec(details);
    const target = (idMatch?.[1] || nameMatch?.[1] || '').trim();
    if (target) allowDesktopAppAlways(target);
    return [true, 'approved app always', true];
  }

  const always =
    choice === 'always' &&
    // Desktop control's "always" is remembered per app above; other explicit kinds are never remembered.
    !requiresExplicitDecision(type) &&
    !isIntegrationConfig(config);

  if (approved && always) {
    if (type === 'shell') {
      session.autoApproveShell = true;
      config.autoApproveShell = true;
    } else {
      session.autoApproveEdits = true;
      config.autoApproveEdits = true;
    }
    if (projectRoot) {
      persistAlwaysAllow(projectRoot, type, details);
    }
  }

  const message = approved ? 'approved by user' : 'denied by user';
  return [approved, message, always];
}
