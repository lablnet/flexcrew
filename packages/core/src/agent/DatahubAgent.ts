import { StructuredTool } from '@langchain/core/tools';
import { applyRolePolicy } from './roles.js';
import { BaseAgent } from './BaseAgent.js';
import { AgentConfig } from '../types/core.js';
import { Workspace } from '../workspace/Workspace.js';

/**
 * DataHubAgent specializes in data research, web extraction with StepWright,
 * dataset versioning, delta tracking, and structured exports.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DatahubAgent extends BaseAgent {
  /** Apply the DataHub capability policy before building the shared agent runtime. */
  constructor(config: AgentConfig, workspace?: Workspace, extraTools: StructuredTool[] = []) {
    super(
      applyRolePolicy('datahub', {
        ...config,
        role: 'datahub',
        agentMode: 'datahub',
      }),
      workspace,
      extraTools
    );
  }
}
