import { AgentRole } from './agent.js';

/**
 * Lifecycle phase of a spawned subagent.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type SubagentPhase = 'idle' | 'running' | 'done' | 'error';

/**
 * Record for a single subagent execution.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface SubagentEntry {
  id: string;
  role: AgentRole;
  task: string;
  phase: SubagentPhase;
  startedAt: string;
  finishedAt?: string;
  currentTool?: string;
  toolCount?: number;
  recentTools?: string[];
}