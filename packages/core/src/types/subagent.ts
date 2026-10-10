import { AgentRole } from './agent.js';

/**
 * Lifecycle phase of a spawned subagent.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type SubagentPhase = 'idle' | 'running' | 'done' | 'error';
// 'idle' is a subagent that is registered but still waiting for a free slot.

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
  /** Short name the parent gave this subtask, for display. */
  label?: string;
  /** The chat this subagent works for; absent in one-agent hosts (CLI). */
  owner?: string;
  /** The parent did not wait for it: it runs on after the turn and the user can stop it. */
  background?: boolean;
  phase: SubagentPhase;
  startedAt: string;
  finishedAt?: string;
  currentTool?: string;
  toolCount?: number;
  recentTools?: string[];
}

/** One tool call a subagent made. */
export interface SubagentStep {
  /** What the call does, in words (for example "Read file · api.ts"). */
  label: string;
  /** When it started, as an ISO time. */
  at: string;
}

/** What a subagent has done so far, for someone watching it. */
export interface SubagentActivity {
  steps: SubagentStep[];
  /** Earlier steps no longer kept because the list is bounded. */
  droppedSteps: number;
  /** The text its model is writing right now; empty between steps. */
  text: string;
  /** Its final report, once it has finished. */
  report?: string;
}

/** A subagent together with its activity. */
export interface SubagentDetail extends SubagentActivity {
  entry: SubagentEntry;
}
