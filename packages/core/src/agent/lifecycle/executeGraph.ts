import { DEFAULT_MAX_TURNS } from '../../types/core.js';
import { safeSkillHistoryMessage } from '../../services/skills/SkillSafeMessages.js';
import { skillSafeCallbacks } from '../../services/skills/SkillSafeCallbacks.js';
import { skillDisclosureGuard, redactSkillValue } from '../../services/skills/SkillProtection.js';
import type { RunnableConfig } from '@langchain/core/runnables';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { CallbackManager } from '@langchain/core/callbacks/manager';
import { StreamingHistory } from '../../services/session/streamingHistory.js';
import { sanitizeMessageHistory } from '../../services/session/sanitizeMessageHistory.js';
import type { AgentGraphResult, AgentRuntime } from '../../types/agent_runtime.js';
import type { BaseMessage } from '@langchain/core/messages';
import { graphConfig } from '../graph/config.js';
import { saveHistory } from './history.js';
import { recordModelDiagnostic } from '../../services/agent/diagnostics.js';

/** Start of the error a turn throws when it runs out of model/tool rounds. */
const TURN_LIMIT_PREFIX = 'This turn reached its execution limit.';

/** Whether `error` is a turn that ran out of rounds (its messages and completed work were kept). */
export function isTurnLimitError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith(TURN_LIMIT_PREFIX);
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
  runConfig?: GraphTurnOptions,
): Promise<AgentGraphResult> {
  const signal = runConfig?.signal as AbortSignal | undefined;
  // Set recursion limit
  const configuredTurns = agent.config.maxTurns ?? DEFAULT_MAX_TURNS;
  const limit =
    maxToolCalls ??
    (agent.agentMode === 'datahub' || agent.role === 'datahub'
      ? Math.max(configuredTurns, 50)
      : configuredTurns);
  // A ReAct round visits both the model and tools nodes, plus finalization steps.
  const recursionLimit = 2 * limit + 10;

  const streaming = agent.config.persistHistory
    ? new StreamingHistory(
        () => {
          const stored = agent.storageProvider?.sessions.load(agent.sessionName);
          if (Array.isArray(stored)) return stored;
          const fallback = (agent.sessionStore as any).load(agent.sessionName);
          if (Array.isArray(fallback)) return fallback;
          return agent.context.state.messages;
        },
        (snapshot) => {
          if (agent.storageProvider?.sessions) {
            agent.storageProvider.sessions.save(agent.sessionName, snapshot);
          } else {
            agent.sessionStore.save(agent.sessionName, snapshot);
          }
        },
        agent.context.state.messages.length,
        agent.config.model,
      )
    : undefined;
  /** Persist the latest streamed text immediately before cancellation unwinds the graph. */
  const flushOnAbort = () => streaming?.flush();
  signal?.addEventListener('abort', flushOnAbort, { once: true });
  let callbacks = runConfig?.callbacks;
  if (streaming || agent.config.verbose) {
    const manager = CallbackManager.configure(runConfig?.callbacks) ?? new CallbackManager();
    if (streaming) manager.addHandler(BaseCallbackHandler.fromMethods(streaming.callbacks), true);
    if (agent.config.verbose) {
      const starts = new Map<string, number>();
      const finish = (event: 'model:complete' | 'model:error', runId: string) => {
        recordModelDiagnostic(agent.config, { event, stream: agent.config.stream, durationMs: Date.now() - (starts.get(runId) ?? Date.now()) });
        starts.delete(runId);
      };
      manager.addHandler(BaseCallbackHandler.fromMethods({
        handleLLMStart(_model: unknown, _prompts: unknown, runId: string) {
          starts.set(runId, Date.now()); recordModelDiagnostic(agent.config, { event: 'model:start', stream: agent.config.stream });
        },
        handleLLMEnd(_output: unknown, runId: string) { finish('model:complete', runId); },
        handleLLMError(_error: unknown, runId: string) { finish('model:error', runId); },
      }), true);
    }
    callbacks = manager;
  }

  // Invoke the graph
  let result: AgentGraphResult;
  try {
    result = await agent.graph.invoke(
      { messages },
      {
        recursionLimit,
        ...graphConfig(agent),
        ...runConfig,
        configurable: {
          ...graphConfig(agent).configurable,
          ...runConfig?.configurable,
        },
        callbacks: skillSafeCallbacks(callbacks, skillDisclosureGuard(agent, agent.sessionName)),
      }
    );
  } catch (error) {
    // Recover completed tools and streamed text for every failure, including Stop.
    let recovered = agent.context.state.messages;
    try {
      const checkpoint = await agent.graph.getState(graphConfig(agent));
      const checkpointMessages = checkpoint?.values?.messages;
      if (checkpointMessages && checkpointMessages.length >= agent.context.state.messages.length)
        recovered = checkpointMessages;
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
        `${TURN_LIMIT_PREFIX} Generated messages and completed work were retained. Send “continue” to proceed; if the same step keeps failing, fix that error before retrying.`,
        { cause: error }
      );
    }
    throw redactSkillValue(error);
  } finally {
    signal?.removeEventListener('abort', flushOnAbort);
    streaming?.close();
  }

  return { ...result, ...(result.messages ? { messages: result.messages.map(safeSkillHistoryMessage) } : {}) };
}
