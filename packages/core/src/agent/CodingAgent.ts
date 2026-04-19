import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { BaseAgent, resolveAgentConfig } from './BaseAgent.js';
import { applyRolePolicy } from './roles.js';

/**
 * Primary Build-mode agent for software engineering — code, git, tests, refactors.
 * Extends {@link BaseAgent} with the `coding` role policy.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CodingAgent extends BaseAgent {
  /**
   * Creates a new CodingAgent.
   *
   * @param config Agent configuration. If not provided, uses defaults.
   * @param workspace Workspace for file operations. If not provided, creates a new one.
   * @param extraTools Additional tools to register with the agent.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    const merged = applyRolePolicy('coding', {
      ...resolveAgentConfig(config),
      role: 'coding',
      agentMode: config?.agentMode ?? 'build',
    });
    super(merged, workspace, extraTools);
  }
}
