import type { RunnableConfig } from '@langchain/core/runnables';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackManager } from '@langchain/core/callbacks/manager';
import { StreamingHistory } from '../../services/session/streamingHistory.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';
import type { AgentRuntime } from '../../types/agent_runtime.js';
import type { BaseMessage } from '@langchain/core/messages';
import { graphConfig } from '../graph/config.js';
import { saveHistory } from './history.js';

interface GraphTurnResult {
  messages?: BaseMessage[];
  [key: string]: unknown;
}
type GraphTurnOptions = RunnableConfig & { invokeOptions?: unknown };

/**
 * Execute a graph turn with bounded rounds and durable streaming recovery.
 * Keeps invocation policy identical for desktop, CLI, and delegated agents.
 * @param messages Prompt context and persisted conversation supplied to the graph.
 * @param maxToolCalls Optional caller override for the model/tool round budget.
 */
export async function executeGraphTurn(
  agent: AgentRuntime,
  messages: BaseMessage[],
  maxToolCalls?: number,
  runConfig?: GraphTurnOptions
): Promise<GraphTurnResult> {
  const signal = runConfig?.signal as AbortSignal | undefined;
  // Set recursion limit
  const configuredTurns = agent.config.maxTurns ?? 25;
  const limit =
    maxToolCalls ??
    (agent.agentMode === 'datahub' || agent.role === 'datahub'
      ? Math.max(configuredTurns, 50)
      : configuredTurns);
  // A ReAct round visits both the model and tools nodes, plus finalization steps.
  const recursionLimit = 2 * limit + 10;

  const streaming = agent.config.persistHistory
    ? new StreamingHistory(
        () => agent.sessionStore.load(agent.sessionName) ?? agent.context.state.messages,
        (snapshot) => agent.sessionStore.save(agent.sessionName, snapshot),
        agent.context.state.messages.length
      )
    : undefined;
  /** Persist the latest streamed text immediately before cancellation unwinds the graph. */
  const flushOnAbort = () => streaming?.flush();
  signal?.addEventListener('abort', flushOnAbort, { once: true });
  let callbacks = runConfig?.callbacks;
  if (streaming) {
    const manager = CallbackManager.configure(runConfig?.callbacks) ?? new CallbackManager();
    manager.addHandler(BaseCallbackHandler.fromMethods(streaming.callbacks), true);
    callbacks = manager;
  }

  // Invoke the graph
  let result: GraphTurnResult;
  try {
    result = await agent.graph.invoke(
      { messages },
      {
        recursionLimit,
        ...graphConfig(agent),
        ...runConfig,
        callbacks,
      }
    );
  } catch (error) {
    // Recover completed tools and streamed text for every failure, including Stop.
    let recovered = agent.context.state.messages;
    try {
      const checkpoint = await agent.graph.getState(graphConfig(agent));
      if (checkpoint?.values?.messages?.length >= agent.context.state.messages.length)
        recovered = checkpoint.values.messages;
    } catch {
      /* Streaming history remains available if the graph cannot be read. */
    }
    agent.context.state.messages = streaming?.merge(recovered) ?? sanitizeMessageHistory(recovered);
    saveHistory(agent);
    const failure = error as { name?: string; lc_error_code?: string };
    if (
      !signal?.aborted &&
      (failure?.name === 'GraphRecursionError' ||
        failure?.lc_error_code === 'GRAPH_RECURSION_LIMIT')
    ) {
      throw new Error(
        'This turn reached its execution limit. Generated messages and completed work were retained. Send “continue” to proceed; if the same step keeps failing, fix that error before retrying.',
        { cause: error }
      );
    }
    throw error;
  } finally {
    signal?.removeEventListener('abort', flushOnAbort);
    streaming?.close();
  }

  return result;
}
