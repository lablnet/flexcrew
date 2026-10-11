import { getParentAgentContext } from '../../agent/parentContext.js';
import { createSubagent } from '../../agent/factory.js';
import { ROLE_PRIVILEGE } from '../../agent/roles.js';
import type { AgentRole } from '../../types/agent.js';
import type { Workspace } from '../../workspace/Workspace.js';
import type { AgentConfig } from '../../types/core.js';
import type { ServerMachineTarget } from '../server/machines.js';
import { toolActivityLabel } from '../../utils/toolResult.js';
import { requestApproval } from './approval.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  updateSubagentTool,
} from './subagentRegistry.js';

export { DELEGABLE_ROLES } from '../../agent/delegableRoles.js';
export type { DelegableRole } from '../../agent/delegableRoles.js';

export interface DelegationRequest {
  role: AgentRole;
  task: string;
  files?: string[];
  /** Skills the specialist should load before starting. */
  skills?: string[];
  workspace: Workspace;
  maxToolCalls?: number;
  /**
   * A machine to work on instead of the parent's folder (`delegate_to_server`). The helper gets that
   * machine's home as its workspace and its own data folder, always starts in Ask mode whatever mode
   * the parent chat is in, and the hand-off is asked (under the chat's permission mode, like any
   * hand-off) naming the machine, even between roles of the same privilege.
   */
  machine?: ServerMachineTarget;
}

/** Task text with an explicit skill-loading instruction when skills were requested. */
export function withSkillPreamble(task: string, skills: string[] = []): string {
  if (skills.length === 0) return task;
  return `Before starting, call use_skill for: ${skills.join(', ')}.\n\n${task}`;
}

/**
 * Whether handing work from `from` to `to` needs user approval (privilege escalation).
 */
export function needsHandoffApproval(from: AgentRole, to: AgentRole): boolean {
  return ROLE_PRIVILEGE[to] > ROLE_PRIVILEGE[from];
}

/**
 * Ask the user to approve a privilege escalation.
 *
 * @returns null when allowed, otherwise a user-facing refusal message
 */
export async function approveHandoff(from: AgentRole, to: AgentRole, reason: string, machine?: ServerMachineTarget): Promise<string | null> {
  if (!machine && !needsHandoffApproval(from, to)) return null;
  const where = machine ? ` on ${machine.connection.name}` : '';
  const [approved, message] = await requestApproval('agent_handoff', `[agent handoff] ${from} -> ${to}${where}: ${reason}`);
  return approved ? null : `[DENIED BY USER] ${message || `Handoff to ${to} was not approved.`}`;
}

/** The parent's settings moved onto a machine: its folder, its own data folder, and Ask mode. */
function onMachine(config: AgentConfig, machine: ServerMachineTarget): AgentConfig {
  return {
    ...config,
    agentMode: 'server',
    remote: { connection: machine.connection, folder: machine.folder },
    projectRoot: machine.projectRoot,
    connectedDirs: [],
    // A chat in Act mode on this computer must not act without asking on a server.
    permissionMode: 'ask',
  };
}

/**
 * Run a task in an ephemeral specialist agent and return its final answer.
 * Shared by `delegate_to_agent` and the role-specific delegate tools.
 */
export async function runDelegation(request: DelegationRequest): Promise<string> {
  const parent = getParentAgentContext();
  if (!parent) return '[ERROR] No primary agent context.';

  const { role, task, workspace } = request;
  // Enforce handoff policy here so legacy role-specific tools cannot bypass it.
  if (parent.agent.config.isSubagent) return '[ERROR] Subagents cannot delegate further.';
  if (role === parent.role) return `[ERROR] You already are the ${role} agent; do the task yourself.`;
  const refusal = await approveHandoff(parent.role, role, task.slice(0, 200), request.machine);
  if (refusal) return refusal;
  const subId = `${role}-${Date.now()}`;
  try {
    registerSubagent(subId, role, task);
    const sub = request.machine
      // No workspace is passed, so the helper builds its own on the machine from `remote`.
      ? createSubagent(onMachine(parent.agent.config, request.machine), role)
      : createSubagent(parent.agent.config, role, workspace);
    for (const file of request.files ?? []) {
      const content = workspace.readFile(file);
      if (!content.startsWith('[ERROR]')) sub.attachFileContent(file, content);
    }
    sub.onToolStart = (name: unknown, input: unknown) => {
      updateSubagentTool(subId, toolActivityLabel(String(name), input));
    };
    sub.onToolEnd = () => updateSubagentTool(subId, undefined);

    const directive =
      'CRITICAL INSTRUCTION: You are an autonomous specialist agent. Do not merely plan, outline, or describe what you will do. You MUST directly call and execute the necessary tools to complete this assigned task right now. Report your final answer only after the actions and tools are executed.';
    const prompt = `${directive}\n\n${withSkillPreamble(task, request.skills)}`;
    await sub.invoke(prompt, undefined, request.maxToolCalls ?? 20);
    const output = sub.getLastAiContent();
    markSubagentDone(subId);
    return `[Delegated to ${role}]\n\n${output || '(No output)'}`;
  } catch (e: any) {
    markSubagentError(subId);
    return `[ERROR] ${role} delegation failed: ${e.message || e}`;
  }
}
