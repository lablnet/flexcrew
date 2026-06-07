import { AgentRuntime } from '../../types/agent_runtime.js';
import { graphConfig } from '../graph/config.js';
import { saveHistory } from './history.js';

/**
 * List checkpoints.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Array of checkpoints
 */
export async function listCheckpoints(agent: AgentRuntime) {
  // Get last 20 graph checkpoints
  const graphPoints = agent.storageProvider?.checkpoints
    ? await agent.storageProvider.checkpoints.listSnapshots(agent.sessionName, 20)
    : await agent.checkpointer.listSnapshots(agent.sessionName, 20);
  // Get last 20 edit checkpoints
  const filePoints = agent.editSnapshots.list();
  // Merge graph and file checkpoints
  const merged = new Map<string, { id: string; label: string; createdAt: string; fileCount: number }>();
  // Add graph checkpoints to merged
  for (const cp of graphPoints) {
    merged.set(cp.id, {
      id: cp.id,
      label: cp.label,
      createdAt: cp.createdAt,
      fileCount: 0,
    });
  }
  // Add file checkpoints to merged
  for (const snap of filePoints) {
    const existing = merged.get(snap.id);
    if (existing) {
      existing.fileCount = snap.fileCount;
      existing.label = snap.label || existing.label;
    } else {
      merged.set(snap.id, snap);
    }
  }

  // Sort merged checkpoints by creation time
  return [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Rewind to a checkpoint.
 *
 * @param agent Agent runtime state
 * @param checkpointId Checkpoint ID
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Message indicating success or failure
 */
export async function rewind(agent: AgentRuntime, checkpointId?: string): Promise<string> {
  let targetId = checkpointId;

  // Get target checkpoint ID if not provided
  if (!targetId) {
    const history = agent.storageProvider?.checkpoints
      ? await agent.storageProvider.checkpoints.listSnapshots(agent.sessionName, 2)
      : await agent.checkpointer.listSnapshots(agent.sessionName, 2);
    // If no graph checkpoints, try file checkpoints
    if (history.length < 2) {
      const fileOnly = agent.editSnapshots.list()[0];
      if (!fileOnly) {
        return 'No checkpoints available. Checkpoints are created during agent steps and before file edits.';
      }
      targetId = fileOnly.id;
    } else {
      targetId = history[1]?.id;
    }
  }

  if (!targetId) {
    return 'No checkpoints available.';
  }

  try {
    // Load graph checkpoint
    const snapshot = await agent.graph.getState(graphConfig(agent, targetId));
    if (snapshot?.values?.messages) {
      agent.context.state.messages = snapshot.values.messages;
      await agent.graph.updateState(
        graphConfig(agent),
        { messages: snapshot.values.messages }
      );
    }
  } catch {
    // fall back to session-only restore below
  }

  // Load file checkpoint
  const fileSnapshot = agent.editSnapshots.load(targetId);
  if (fileSnapshot) {
    agent.editSnapshots.applyRestore(fileSnapshot, agent.workspace);
  }

  // Save history
  saveHistory(agent);
  const label = fileSnapshot?.label || targetId;
  const createdAt = fileSnapshot?.createdAt || '';
  return `Restored LangGraph checkpoint [${label}]${createdAt ? ` from ${createdAt}` : ''}`;
}
