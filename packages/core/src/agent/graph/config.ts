import { AgentRuntime } from '../../types/agent_runtime.js';

/**
 * Build graph config for the given checkpoint ID.
 *
 * @param agent Agent runtime state
 * @param checkpointId Optional checkpoint ID
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Graph config
 */
export function graphConfig(agent: AgentRuntime, checkpointId?: string) {
  return {
    configurable: {
      thread_id: agent.sessionName,
      // Add checkpoint ID if provided
      ...(checkpointId ? { checkpoint_id: checkpointId } : {}),
    },
  };
}

/**
 * Get current graph checkpoint ID.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Current graph checkpoint ID
 */
export async function currentGraphCheckpointId(agent: AgentRuntime): Promise<string | undefined> {
  try {
    // Get graph state
    const snap = await agent.graph.getState(graphConfig(agent));
    // Return checkpoint ID
    return snap.config?.configurable?.checkpoint_id as string | undefined;
  } catch {
    // Return undefined if no checkpoint found
    return undefined;
  }
}
