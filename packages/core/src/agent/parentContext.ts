/**
 * Module-scoped parent agent context for delegation and subagent spawning.
 */
import { AgentRuntime } from './types.js';
import { AgentMode, AgentRole } from '../types/agent.js';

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
}

let parentContext: ParentAgentContext | null = null;

/**
 * Set the active parent agent context (or clear it).
 *
 * @param ctx Parent context, or null to clear
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function setParentAgentContext(ctx: ParentAgentContext | null): void {
  parentContext = ctx;
}

/**
 * Get the current parent agent context, if any.
 *
 * @returns Parent context or null
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getParentAgentContext(): ParentAgentContext | null {
  return parentContext;
}
