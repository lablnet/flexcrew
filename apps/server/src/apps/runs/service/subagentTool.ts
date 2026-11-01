import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { textOf, type AgentTool } from './agentLoop.js';

/**
 * Builds the `spawn_subagent` tool so the main web agent can delegate focused research,
 * review, or synthesis subtasks to a scoped child model call (no recursive spawning).
 */
export function buildSubagentTool(model: BaseChatModel, signal: AbortSignal): AgentTool {
  return {
    describe: (input) => `Sub-agent (${String(input.role ?? 'specialist')}): ${String(input.task ?? '').slice(0, 60)}`,
    tool: new DynamicStructuredTool({
      name: 'spawn_subagent',
      description: 'Delegate an isolated research, code review, or analysis subtask to a specialist sub-agent and get its concise report.',
      schema: z.object({
        role: z.string().min(1).max(80).describe('Short specialist role, e.g. "Code Reviewer" or "Researcher"'),
        task: z.string().min(1).max(8000).describe('Self-contained task prompt and context for the sub-agent'),
      }),
      func: async ({ role, task }) => {
        signal.throwIfAborted();
        const reply = await model.invoke(
          [
            new SystemMessage(`You are a focused FlexCrew specialist sub-agent acting as: ${role}. Return a concise, structured report.`),
            new HumanMessage(task),
          ],
          { signal },
        );
        return textOf(reply.content) || '(sub-agent returned empty output)';
      },
    }),
  };
}
