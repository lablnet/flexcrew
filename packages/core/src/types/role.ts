import { AgentRole } from '../types/agent.js';

export interface RolePolicy {
  role: AgentRole;
  appendSystemPrompt?: string;
  allowedTools?: string[];
  disallowedTools?: string[];
  maxToolCalls?: number;
}
