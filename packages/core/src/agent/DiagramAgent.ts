import { StructuredTool } from '@langchain/core/tools';
import { Workspace } from '../workspace/Workspace.js';
import { AgentConfig } from '../types/core.js';
import { BaseAgent, resolveAgentConfig } from './BaseAgent.js';
import { applyRolePolicy } from './roles.js';

/**
 * Primary Diagram-mode agent — creates and edits Mermaid diagrams in the live Diagram Studio.
 */
export class DiagramAgent extends BaseAgent {
  constructor(config?: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    const merged = applyRolePolicy('diagram', {
      ...resolveAgentConfig(config),
      role: 'diagram',
      agentMode: config?.agentMode ?? 'diagram',
    });
    super(merged, workspace, extraTools);
  }
}
