/**
 * In-memory registry tracking spawned specialist subagents and their lifecycle.
 */
import { AgentRole } from '../types/agent.js';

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
}

// Store all subagents
const entries = new Map<string, SubagentEntry>();

/**
 * Register a new subagent as running.
 *
 * @param id Subagent identifier
 * @param role Specialist role
 * @param task Task description (truncated for display)
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function registerSubagent(id: string, role: AgentRole, task: string): void {
  entries.set(id, {
    id,
    role,
    task: task.slice(0, 120),
    phase: 'running',
    startedAt: new Date().toISOString(),
  });
}

/**
 * Mark a subagent as successfully completed.
 *
 * @param id Subagent identifier
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function markSubagentDone(id: string): void {
  const e = entries.get(id);
  if (e) {
    entries.set(id, { ...e, phase: 'done', finishedAt: new Date().toISOString() });
  }
}

/**
 * Mark a subagent as failed.
 *
 * @param id Subagent identifier
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function markSubagentError(id: string): void {
  const e = entries.get(id);
  if (e) {
    entries.set(id, { ...e, phase: 'error', finishedAt: new Date().toISOString() });
  }
}

/**
 * List subagents currently in the running phase.
 *
 * @returns Active subagent entries
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getActiveSubagents(): SubagentEntry[] {
  return [...entries.values()].filter((e) => e.phase === 'running');
}

/**
 * List all subagent entries regardless of phase.
 *
 * @returns All subagent entries
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getAllSubagentEntries(): SubagentEntry[] {
  return [...entries.values()];
}

/**
 * Remove finished or errored subagents from the registry.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function clearFinishedSubagents(): void {
  for (const [id, e] of entries) {
    if (e.phase === 'done' || e.phase === 'error') entries.delete(id);
  }
}

/**
 * Clear all subagent entries from the registry.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function clearAllSubagents(): void {
  entries.clear();
}

/**
 * Build a short status label for UI display (active task or last outcome).
 *
 * @returns Human-readable subagent status string
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function formatSubagentStatusLabel(): string {
  const active = getActiveSubagents();
  if (active.length === 0) {
    const recent = getAllSubagentEntries().filter((e) => e.phase !== 'running');
    const last = recent[recent.length - 1];
    if (last?.phase === 'done') return 'subagent: finished';
    if (last?.phase === 'error') return 'subagent: failed';
    return 'ready';
  }
  if (active.length === 1) {
    const a = active[0];
    if (a.role === 'coding') {
      return `subagent: ${a.task || 'working...'}`;
    }
    return `subagent (${a.role}): ${a.task || 'working...'}`;
  }
  return `subagents: ${active.length} active`;
}
