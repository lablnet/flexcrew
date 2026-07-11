import { ApprovalHandler, ApprovalType } from '../../types/core.js';
import { evaluatePermission, loadPermissionRules } from './permissionRules.js';
import { currentToolSignal } from './interrupt.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { isIntegrationConfig } from '../connectors/agentPolicy.js';
import { PLAN_MODE_DENIAL, permissionModeDecision, requiresExplicitDecision } from './approvalPolicy.js';

let _handler: ApprovalHandler | null = null;
let _projectRoot: string | null = null;

export function setGlobalApprovalHandler(handler: ApprovalHandler | null): void {
  _handler = handler;
}

export function setApprovalProjectRoot(projectRoot: string): void {
  _projectRoot = projectRoot;
}

export async function requestApproval(
  type: ApprovalType,
  details: string,
  targets?: readonly string[]
): Promise<[boolean, string]> {
  const signal = currentToolSignal();
  if (signal?.aborted) return [false, 'interrupted'];

  const parentCtx = getParentAgentContext();
  const integration = !!parentCtx && isIntegrationConfig(parentCtx.agent.config);
  // Sensitive kinds and connector helpers always need a person; see approvalPolicy.ts.
  const explicit = requiresExplicitDecision(type) || integration;
  if (type === 'skill_network' && parentCtx?.agent.config.isSubagent)
    return [false, 'Skill network access requires a human decision.'];
  // The chat's permission mode comes first: Plan mode blocks before any saved rule can allow, and
  // a helper agent inherits the mode it was started in.
  const mode = permissionModeDecision(parentCtx?.agent.config.permissionMode, type);
  if (mode === 'block') return [false, PLAN_MODE_DENIAL];
  const projectRoot = parentCtx?.agent.config.projectRoot ?? _projectRoot;
  if (projectRoot) {
    const rules = loadPermissionRules(projectRoot);
    const decisions = targets
      ? targets.map((target) => evaluatePermission(type, target, rules, true))
      : [evaluatePermission(type, details, rules)];
    if (decisions.includes('deny')) return [false, 'denied by permissions.json'];
    if (!explicit && decisions.length && decisions.every((decision) => decision === 'allow')) {
      return [true, 'allowed by permissions.json'];
    }
  }
  if (!explicit && parentCtx?.agent.config.isSubagent) {
    return [true, 'auto-approved for subagent'];
  }
  // Checked after permissions.json so a saved "deny" rule still wins over the mode.
  if (!explicit && mode === 'allow') return [true, 'allowed by permission mode'];

  if (!_handler) {
    return explicit ? [false, 'No human approval handler is available.'] : [true, 'auto-approved'];
  }

  try {
    const handlerType = integration && type !== 'filesystem_access' ? 'integration_action' : type;
    const [approved, message] = await _handler(
      handlerType,
      integration ? `[${type}] ${details}` : details
    );
    if (signal?.aborted) return [false, 'interrupted'];
    return [approved, message];
  } catch (e: any) {
    return [false, `Approval check error: ${e.message || e}`];
  }
}
