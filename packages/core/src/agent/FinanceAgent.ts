import { BaseAgent } from './BaseAgent.js';
import { applyRolePolicy } from './roles.js';
import type { AgentConfig } from '../types/core.js';
import type { Workspace } from '../workspace/Workspace.js';

/** Finance uses the shared streaming runtime with read-only, scoped financial tools. */
export class FinanceAgent extends BaseAgent {
  constructor(config: AgentConfig, workspace?: Workspace) {
    super(applyRolePolicy('finance', { ...config, role: 'finance', agentMode: 'finance' }), workspace, []);
  }
}
