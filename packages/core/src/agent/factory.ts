import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { AgentRole } from '../types/agent.js';
import { BaseAgent } from './BaseAgent.js';
import { ChatAgent } from './ChatAgent.js';
import { CodingAgent } from './CodingAgent.js';
import { CoworkAgent } from './CoworkAgent.js';
import { DesignAgent } from './DesignAgent.js';
import { DiagramAgent } from './DiagramAgent.js';
import { FinanceAgent } from './FinanceAgent.js';
import { DatahubAgent } from './DatahubAgent.js';
import { applyRolePolicy, inferRoleFromMode } from './roles.js';
import { DEFAULT_AGENT_CONFIG } from './constants.js';
import { AgentInstance } from '../types/agent_instance.js';

export type { AgentInstance } from '../types/agent_instance.js';

/**
 * Create a primary or specialist agent for the given role.
 *
 * @param config Optional agent configuration
 * @param workspace Optional workspace override
 * @param extraTools Optional extra tools
 * @returns CodingAgent, CoworkAgent, DatahubAgent, or BaseAgent
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createAgent(
  config?: AgentConfig,
  workspace?: Workspace,
  extraTools: StructuredTool[] = []
): AgentInstance {
  const base: AgentConfig = { ...DEFAULT_AGENT_CONFIG, ...config };
  const role: AgentRole = base.role ?? inferRoleFromMode(base.agentMode ?? 'build');
  const merged = applyRolePolicy(role, { ...base, role });

  if (role === 'cowork') return new CoworkAgent(merged, workspace, extraTools);
  if (role === 'chat') return new ChatAgent(merged, workspace, extraTools);
  if (role === 'design') return new DesignAgent(merged, workspace, extraTools);
  if (role === 'diagram') return new DiagramAgent(merged, workspace, extraTools);
  if (role === 'datahub') return new DatahubAgent(merged, workspace, extraTools);
  if (role === 'finance') return new FinanceAgent(merged, workspace);
  if (role === 'coding') return new CodingAgent(merged, workspace, extraTools);
  return new BaseAgent(merged, workspace, extraTools);
}

/** What a custom specialist changes about its base role (see `services/specialists/specialistDefinitions.ts`). */
export interface SubagentCustomization {
  /** `provider:model` to run with instead of the parent's. */
  model?: string;
  /** The tools its definition names: of what the role and the user's settings allow, only these. Empty means none. */
  tools?: string[];
  /** Instructions added after the role's own. */
  prompt?: string;
}

/**
 * Spawn an isolated specialist agent (separate session, no parent history).
 *
 * @param parent Parent agent configuration
 * @param role Specialist role
 * @param workspace Optional workspace override
 * @param custom What a custom specialist changes about the role
 * @returns Specialist agent instance
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function createSubagent(
  parent: AgentConfig,
  role: AgentRole,
  workspace?: Workspace,
  custom: SubagentCustomization = {}
): AgentInstance {
  const subConfig = applyRolePolicy(role, {
    ...parent,
    ...(custom.model ? { model: custom.model } : {}),
    sessionName: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    isSubagent: true,
    persistHistory: false,
    role,
  });
  return createAgent(
    {
      ...subConfig,
      // A limit on top of the role's and the user's rules (`AgentConfig.onlyTools`): it only takes tools away.
      ...(custom.tools ? { onlyTools: custom.tools } : {}),
      ...(custom.prompt ? { appendSystemPrompt: [subConfig.appendSystemPrompt, custom.prompt].filter(Boolean).join('\n\n') } : {}),
    },
    workspace
  );
}
