import { ApprovalHandler, ApprovalType } from '../../types/core.js';
import { evaluatePermission, loadPermissionRules } from './permissionRules.js';
import { currentToolSignal } from './interrupt.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { isIntegrationConfig } from '../connectors/agentPolicy.js';
import { currentAgentScope } from '../../agent/scope.js';
import { classifyCommand, recordAutoDecision } from './autoClassifier.js';
import { askSafetyCheck, lastUserRequest } from './safetyCheck.js';
import { allowedByReadOnlyFamilies } from './allowSuggestions.js';
import { PLAN_MODE_DENIAL, effectivePermissionMode, permissionModeDecision, requiresExplicitDecision } from './approvalPolicy.js';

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
  const mode = permissionModeDecision(effectivePermissionMode(parentCtx?.agent.config.role, parentCtx?.agent.config.permissionMode), type);
  if (mode === 'block') return [false, PLAN_MODE_DENIAL];
  const scope = currentAgentScope();
  // The scope's own values when it sets them; the module-level ones are the single-agent fallback.
  const handler = scope?.approvalHandler !== undefined ? scope.approvalHandler : _handler;
  const fallbackRoot = scope?.approvalProjectRoot !== undefined ? scope.approvalProjectRoot : _projectRoot;
  const projectRoot = parentCtx?.agent.config.projectRoot ?? fallbackRoot;
  if (projectRoot) {
    const rules = loadPermissionRules(projectRoot);
    const decisions = targets
      ? targets.map((target) => evaluatePermission(type, target, rules, true))
      : [evaluatePermission(type, details, rules)];
    if (decisions.includes('deny')) return [false, 'denied by permissions.json'];
    // A read-only family the user chose to always allow; the command is checked as read-only again right here.
    if (!explicit && type === 'shell' && allowedByReadOnlyFamilies(details, rules)) return [true, 'allowed by a saved rule for read-only commands'];
    if (!explicit && decisions.length && decisions.every((decision) => decision === 'allow')) {
      return [true, 'allowed by permissions.json'];
    }
  }
  // A Server helper (`delegate_to_server`) works on a machine other people may depend on: its
  // commands are asked like the user's own chat's, never approved because it is a helper.
  if (!explicit && parentCtx?.agent.config.isSubagent && parentCtx.agent.config.role !== 'server') {
    return [true, 'auto-approved for subagent'];
  }
  // Checked after permissions.json so a saved "deny" rule still wins over the mode.
  if (!explicit && mode === 'allow') return [true, 'allowed by permission mode'];
  // Auto mode: rules first, then the safety-check model; anything but a clear "allow" asks below.
  if (!explicit && mode === 'classify' && parentCtx) {
    const verdict = await classifyCommand({
      command: details,
      folder: parentCtx.agent.config.projectRoot,
      request: lastUserRequest(parentCtx.agent),
      askModel: prompt => askSafetyCheck(parentCtx.agent, prompt),
    });
    recordAutoDecision(parentCtx.agent.sessionName, details, verdict);
    if (signal?.aborted) return [false, 'interrupted'];
    if (verdict.decision === 'allow') return [true, `allowed by Auto mode (${verdict.reason})`];
  }

  if (!handler) {
    return explicit ? [false, 'No human approval handler is available.'] : [true, 'auto-approved'];
  }

  try {
    const handlerType = integration && type !== 'filesystem_access' ? 'integration_action' : type;
    const [approved, message] = await handler(
      handlerType,
      integration ? `[${type}] ${details}` : details
    );
    if (signal?.aborted) return [false, 'interrupted'];
    return [approved, message];
  } catch (e: any) {
    return [false, `Approval check error: ${e.message || e}`];
  }
}
