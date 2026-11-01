import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage } from '@langchain/core/messages';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { runAgentLoop, type AgentTool } from './agentLoop.js';

/** Tools a specialist may use: reading and searching only, never changing the user's data. */
const READ_ONLY_TOOLS = new Set(['list_files', 'read_file', 'web_search', 'read_url', 'list_skills', 'use_skill', 'read_memory', 'list_diagrams', 'read_diagram', 'list_designs', 'read_design', 'list_datasets', 'read_dataset', 'list_holdings']);
const SUBAGENT_STEPS = 6;

/**
 * Builds the `spawn_subagent` tool so the main web agent can delegate focused research,
 * review, or synthesis subtasks to a scoped child model call (no recursive spawning).
 */
export function buildSubagentTool(model: BaseChatModel, signal: AbortSignal, available: readonly AgentTool[] = []): AgentTool {
  const readOnly = available.filter((entry) => READ_ONLY_TOOLS.has(entry.tool.name));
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
        const result = await runAgentLoop({
          model,
          tools: readOnly,
          system: `You are a focused FlexCrew specialist sub-agent acting as: ${role}. You can read and search but not change anything. Finish with a concise, structured report.`,
          history: [new HumanMessage(task)],
          signal,
          maxSteps: SUBAGENT_STEPS,
          hooks: { onDelta: () => undefined, onInterimText: () => undefined, onToolStart: () => undefined, onToolEnd: () => undefined },
        });
        if (result.exhausted) return '[INCOMPLETE] The specialist ran out of steps before reporting.';
        return result.text || '(sub-agent returned empty output)';
      },
    }),
  };
}
