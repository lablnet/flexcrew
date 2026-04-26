import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { BaseAgent, resolveAgentConfig } from './BaseAgent.js';
import { applyRolePolicy } from './roles.js';

/**
 * Primary Design-mode agent — visual UI/UX on a live canvas.
 */
export class DesignAgent extends BaseAgent {
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    const merged = applyRolePolicy('design', {
      ...resolveAgentConfig(config),
      role: 'design',
      agentMode: config?.agentMode ?? 'design',
    });
    super(merged, workspace, extraTools);
  }
}