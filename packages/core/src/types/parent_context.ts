import { AgentMode, AgentRole } from './agent.js';
import { AgentRuntime } from './agent_runtime.js';

/**
 * Snapshot of the primary agent used when spawning specialists.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface ParentAgentContext {
  agent: AgentRuntime;
  role: AgentRole;
  agentMode: AgentMode;
  onFileWrite?: (filename: string, previousContent: string | null) => void;
}