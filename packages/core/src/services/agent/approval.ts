import { ApprovalHandler, ApprovalType } from '../../types/core.js';
import { evaluatePermission, loadPermissionRules } from './permissionRules.js';
import { currentToolSignal } from './interrupt.js';
import { getParentAgentContext } from '../../agent/parentContext.js';

let _handler: ApprovalHandler | null = null;
let _projectRoot: string | null = null;

export function setGlobalApprovalHandler(handler: ApprovalHandler | null): void {
  _handler = handler;
}

export function setApprovalProjectRoot(projectRoot: string): void {
  _projectRoot = projectRoot;
}

export async function requestApproval(type: ApprovalType, details: string): Promise<[boolean, string]> {
  const signal = currentToolSignal();
  if (signal?.aborted) return [false, 'interrupted'];

  const explicit = type === 'skill_network';
  const parentCtx = getParentAgentContext();
  if (explicit && parentCtx?.agent.config.isSubagent) return [false, 'Skill network access requires a human decision.'];
  if (parentCtx?.agent.config.isSubagent) {
    return [true, 'auto-approved for subagent'];
  }
  if (_projectRoot) {
    const rules = loadPermissionRules(_projectRoot);
    const decision = evaluatePermission(type, details, rules);
    if (!explicit && decision === 'allow') return [true, 'allowed by permissions.json'];
    if (decision === 'deny') return [false, 'denied by permissions.json'];
  }

  if (!_handler) {
    return explicit ? [false, 'No human approval handler is available.'] : [true, 'auto-approved'];
  }

  try {
    const [approved, message] = await _handler(type, details);
    if (signal?.aborted) return [false, 'interrupted'];
    return [approved, message];
  } catch (e: any) {
    return [false, `Approval check error: ${e.message || e}`];
  }
}
