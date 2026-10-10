/**
 * In-memory registry tracking spawned specialist subagents and their lifecycle.
 */
import { AgentRole } from '../../types/agent.js';
import { SubagentDetail, SubagentEntry, SubagentPhase } from '../../types/subagent.js';
import { getSubagentActivity } from './subagentActivity.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { owningSessionName } from '../../utils/sessionNames.js';

export type { SubagentEntry, SubagentPhase } from '../../types/subagent.js';

// Store all subagents
const mainEntries = new Map<string, SubagentEntry>();
function entries() {
  return getParentAgentContext()?.agent.conversationBranch?.subagents ?? mainEntries;
}

/** Finished entries kept per registry; older ones are dropped so a long-lived host stays bounded. */
const MAX_FINISHED_ENTRIES = 40;

function isFinished(entry: SubagentEntry): boolean {
  return entry.phase === 'done' || entry.phase === 'error';
}

function pruneFinished(current: Map<string, SubagentEntry>): void {
  const finished = [...current.values()].filter(isFinished);
  for (const entry of finished.slice(0, Math.max(0, finished.length - MAX_FINISHED_ENTRIES))) {
    current.delete(entry.id);
  }
}

/** The chat the calling agent works for, when the call runs inside an agent's tool. */
function currentOwner(): string | undefined {
  const parent = getParentAgentContext();
  return parent ? owningSessionName(parent.agent) : undefined;
}

export interface RegisterSubagentOptions {
  /** Short display name for the subtask. */
  label?: string;
  /** Register as waiting for a free slot; `markSubagentRunning` starts it. */
  waiting?: boolean;
  /** The parent does not wait for it; it can be stopped by the user. */
  background?: boolean;
}

type SubagentChangeListener = () => void;
const listeners = new Set<SubagentChangeListener>();

export function subscribeSubagentChanges(listener: SubagentChangeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifySubagentChange(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener error
    }
  }
}

/**
 * Register a new subagent as running.
 *
 * @param id Subagent identifier
 * @param role Specialist role
 * @param task Task description (truncated for display)
 * @param options Display label, and whether it starts out waiting for a slot
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function registerSubagent(id: string, role: AgentRole, task: string, options: RegisterSubagentOptions = {}): void {
  const current = entries();
  const label = options.label?.trim().slice(0, 60);
  current.set(id, {
    id,
    role,
    task: task.slice(0, 120),
    ...(label ? { label } : {}),
    ...(options.background ? { background: true } : {}),
    owner: currentOwner(),
    phase: options.waiting ? 'idle' : 'running',
    startedAt: new Date().toISOString(),
  });
  pruneFinished(current);
  notifySubagentChange();
}

/**
 * Move a waiting subagent to running once it has a slot.
 *
 * @param id Subagent identifier
 */
export function markSubagentRunning(id: string): void {
  const e = entries().get(id);
  if (e && e.phase === 'idle') {
    entries().set(id, { ...e, phase: 'running', startedAt: new Date().toISOString() });
    notifySubagentChange();
  }
}

/**
 * Mark a subagent as successfully completed.
 *
 * @param id Subagent identifier
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function markSubagentDone(id: string): void {
  const e = entries().get(id);
  if (e) {
    entries().set(id, { ...e, phase: 'done', finishedAt: new Date().toISOString(), currentTool: undefined });
    notifySubagentChange();
  }
}

/**
 * Update the active tool/action being performed by a subagent.
 *
 * @param id Subagent identifier
 * @param toolDescription Brief human-readable description of the tool/action
 */
export function updateSubagentTool(id: string, toolDescription?: string): void {
  const e = entries().get(id);
  if (e) {
    const toolCount = (e.toolCount ?? 0) + (toolDescription ? 1 : 0);
    let recentTools = e.recentTools ? [...e.recentTools] : [];
    if (toolDescription && !recentTools.includes(toolDescription)) {
      recentTools.push(toolDescription);
      if (recentTools.length > 8) recentTools = recentTools.slice(-8);
    }
    entries().set(id, { ...e, currentTool: toolDescription, toolCount, recentTools });
    notifySubagentChange();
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
  const e = entries().get(id);
  if (e) {
    entries().set(id, { ...e, phase: 'error', finishedAt: new Date().toISOString() });
    notifySubagentChange();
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
  return [...entries().values()].filter((e) => e.phase === 'running' || e.phase === 'idle');
}

/**
 * List all subagent entries regardless of phase.
 *
 * @returns All subagent entries
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getAllSubagentEntries(): SubagentEntry[] {
  return [...entries().values()];
}

/**
 * Subagents of one chat. A host that runs several chats must use this, never the whole list:
 * another chat's subagents are not this chat's to show. Entries without an owner come from
 * one-agent hosts and commands, and belong to whichever chat is asking.
 *
 * @param owner The chat's session name
 */
export function getSubagentEntriesFor(owner: string): SubagentEntry[] {
  return getAllSubagentEntries().filter((entry) => !entry.owner || entry.owner === owner);
}

/**
 * One of a chat's subagents with what it has done so far, or null when the chat has no such
 * subagent. Another chat's subagent looks exactly like a missing one.
 *
 * @param owner The chat's session name
 * @param id Subagent identifier
 */
export function getSubagentDetailFor(owner: string, id: string): SubagentDetail | null {
  const entry = getSubagentEntriesFor(owner).find((candidate) => candidate.id === id);
  return entry ? { entry, ...getSubagentActivity(id) } : null;
}

/**
 * Forget one chat's finished subagents (a new turn starts with a clean list).
 *
 * @param owner The chat's session name
 */
export function clearFinishedSubagentsFor(owner: string): void {
  let changed = false;
  for (const [id, entry] of mainEntries) {
    if (isFinished(entry) && (!entry.owner || entry.owner === owner)) {
      mainEntries.delete(id);
      changed = true;
    }
  }
  if (changed) notifySubagentChange();
}

/**
 * Remove finished or errored subagents from the registry.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function clearFinishedSubagents(): void {
  const current = entries();
  for (const [id, e] of current) {
    if (isFinished(e)) current.delete(id);
  }
  notifySubagentChange();
}

/**
 * Clear all subagent entries from the registry.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function clearAllSubagents(): void {
  entries().clear();
  notifySubagentChange();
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
