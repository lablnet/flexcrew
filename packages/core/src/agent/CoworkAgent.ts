import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { BaseAgent, resolveAgentConfig } from './BaseAgent.js';
import { applyRolePolicy } from './roles.js';

/**
 * Primary Cowork-mode agent for knowledge work — documents, research, file organization.
 * Extends {@link BaseAgent} with the `cowork` role policy.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class CoworkAgent extends BaseAgent {
  /**
   * Creates a new CoworkAgent.
   *
   * @param config Agent configuration. If not provided, uses defaults.
   * @param workspace Workspace for file operations. If not provided, creates a new one.
   * @param extraTools Additional tools to register with the agent.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    const merged = applyRolePolicy('cowork', {
      ...resolveAgentConfig(config),
      role: 'cowork',
      agentMode: config?.agentMode ?? 'cowork',
    });
    super(merged, workspace, extraTools);
  }
}
