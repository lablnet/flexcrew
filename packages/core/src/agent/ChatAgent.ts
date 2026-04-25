import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { BaseAgent, resolveAgentConfig } from './BaseAgent.js';
import { applyRolePolicy } from './roles.js';

/**
 * Primary Chat-mode agent for conversational Q&A with read-only tool access.
 * Extends {@link BaseAgent} with the `chat` role policy.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ChatAgent extends BaseAgent {
  /**
   * Creates a new ChatAgent.
   *
   * @param config Agent configuration. If not provided, uses defaults.
   * @param workspace Workspace for file operations. If not provided, creates a new one.
   * @param extraTools Additional tools to register with the agent.
   *
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   */
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    const merged = applyRolePolicy('chat', {
      ...resolveAgentConfig(config),
      role: 'chat',
      agentMode: config?.agentMode ?? 'chat',
    });
    super(merged, workspace, extraTools);
  }
}
