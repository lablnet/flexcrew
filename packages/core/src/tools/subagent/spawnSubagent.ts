/**
 * Subagent tool: spawn a specialist agent to execute an isolated subtask.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { createSubagent } from '../../agent/factory.js';
import { AgentRole } from '../../types/agent.js';
import type { AgentInstance } from '../../types/agent_instance.js';
import { ROLE_POLICIES } from '../../agent/roles.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  markSubagentRunning,
  updateSubagentTool,
} from '../../services/agent/subagentRegistry.js';
import { acquireSubagentSlot } from '../../services/agent/subagentSlots.js';
import { appendSubagentText, recordSubagentReport, recordSubagentStep } from '../../services/agent/subagentActivity.js';
import { BaseCallbackHandler } from '@langchain/core/callbacks/base';
import { toolActivityLabel } from '../../utils/toolResult.js';
import {
  SPAWN_SUBAGENT_TOOL_DESCRIPTION,
  SUBAGENT_FINAL_REPORT_REQUEST,
  subagentBrief,
} from '../../prompts/tools/orchestration/spawnSubagent.js';
import { INTEGRATION_ROLES, isIntegrationConfig } from '../../services/connectors/agentPolicy.js';
import { createAgentGraph, getAgentTools } from '../../agent/graph/builder.js';
import { buildSystemPrompt } from '../../agent/prompt/builder.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import { DELEGABLE_ROLES } from '../../agent/delegableRoles.js';
import { isTurnLimitError } from '../../agent/lifecycle/executeGraph.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { extractTextContent } from '../../utils/messageContent.js';

/** Tool rounds for a role whose policy sets no limit of its own (coding, cowork). */
const DEFAULT_SUBAGENT_ROUNDS = 30;

const spawnSubagentSchema = z.object({
  task: z
    .string()
    .describe(
      'The full brief for the subagent. It sees nothing of this conversation: give the goal, the exact folders or files, what is already known, and what the report must contain.'
    ),
  role: z
    .enum(DELEGABLE_ROLES)
    .optional()
    .describe('Specialist role. Defaults to coding in Build mode, cowork in Cowork mode.'),
  label: z
    .string()
    .max(60)
    .optional()
    .describe('A 3-6 word name for this subtask, shown to the user while it runs (for example "Review backend auth").'),
  files: z
    .array(z.string())
    .optional()
    .describe("Optional workspace files to preload into the specialist's context"),
});

/** Characters of a subagent's notes handed back when it wrote no final report. */
const NOTES_LIMIT = 12_000;

/**
 * What the subagent reports. A model can end on a message without text (it ran out of output
 * tokens while thinking, or stopped after a tool call); then what it wrote along the way is
 * returned, clearly marked, so its work is not lost as an empty report.
 */
function reportOf(subagent: AgentInstance): string {
  const final = subagent.getLastAiContent().trim();
  if (final) return final;
  const notes = subagent.context.state.messages
    .filter((message) => message.getType() === 'ai')
    .map((message) => extractTextContent(message.content).trim())
    .filter(Boolean);
  if (notes.length === 0) return '[NO REPORT] This specialist ended without writing anything. Nothing it was asked about has been checked; run it again with a narrower task.';
  return `[NOTES ONLY] This specialist ended without a final report. These are its notes along the way; treat anything they do not mention as not checked.\n\n${notes.join('\n\n').slice(-NOTES_LIMIT)}`;
}

/**
 * Run the subagent to a report. A subagent that uses up its rounds is asked once for a report of
 * what it has, so a long exploration is never thrown away as an error.
 */
async function runToReport(subagent: AgentInstance, task: string, rounds: number, run: { signal?: AbortSignal; callbacks?: BaseCallbackHandler[] }): Promise<string> {
  const { signal } = run;
  try {
    await subagent.invoke(subagentBrief(task, rounds), undefined, rounds, run);
    return reportOf(subagent);
  } catch (error) {
    if (signal?.aborted || !isTurnLimitError(error)) throw error;
    try {
      await subagent.invoke(SUBAGENT_FINAL_REPORT_REQUEST, undefined, 1, run);
    } catch (finalError) {
      // A model that still calls tools runs into the limit again; what it wrote so far is used.
      if (signal?.aborted || !isTurnLimitError(finalError)) throw finalError;
    }
    const partial = reportOf(subagent);
    return `[INCOMPLETE] This specialist used all ${rounds} of its tool rounds, so the report covers only what it got to. Treat anything it does not mention as not checked.\n\n${partial}`;
  }
}

/**
 * Spawns a role-specific subagent, runs its task, and returns the specialist report.
 *
 * Several calls in one model message run at the same time; `acquireSubagentSlot` bounds how many
 * per chat. Everything a subagent does stays inside the calling chat's `AgentScope` (it has none
 * of its own), so the chat's approvals, Stop, provider limiter and spending limits all apply.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class SpawnSubagentTool extends CoreTool<typeof spawnSubagentSchema> {
  name = 'spawn_subagent';
  description = SPAWN_SUBAGENT_TOOL_DESCRIPTION;
  schema = spawnSubagentSchema;

  async _call({ task, role, label, files = [] }: z.infer<typeof spawnSubagentSchema>): Promise<string> {
    const ws = this.workspace;
    const parent = getParentAgentContext();
    if (!parent) {
      return '[ERROR] Subagent subsystem is not configured (no primary agent).';
    }
    // One level only: a subagent starting subagents would multiply without bound and could wait
    // forever for a slot its own parent holds.
    if (parent.agent.config.isSubagent) {
      return '[DENIED] A subagent cannot start subagents. Do the task yourself and report back.';
    }

    const resolvedRole: AgentRole =
      role ??
      (isIntegrationConfig(parent.agent.config)
        ? 'integration'
        : parent.agentMode === 'cowork'
          ? 'cowork'
          : 'coding');

    if (isIntegrationConfig(parent.agent.config) && !INTEGRATION_ROLES.includes(resolvedRole)) {
      return '[DENIED] Connector helpers cannot hand off to broader roles or delegate recursively.';
    }

    const subId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const signal = currentToolSignal();
    registerSubagent(subId, resolvedRole, task, { label, waiting: true });

    let release: (() => void) | undefined;
    try {
      release = await acquireSubagentSlot(owningSessionName(parent.agent), signal);
      markSubagentRunning(subId);

      const subagent = createSubagent(parent.agent.config, resolvedRole, ws);
      if (isIntegrationConfig(subagent.config)) {
        const permitted = new Set(getAgentTools(parent.agent).map((tool) => tool.name));
        subagent.mcpTools = parent.agent.mcpTools.filter((tool) => permitted.has(tool.name));
        subagent.setGraph(createAgentGraph(subagent, buildSystemPrompt(subagent)));
      }

      for (const f of files) {
        try {
          const content = ws.readFile(f);
          if (!content.startsWith('[ERROR]')) {
            subagent.attachFileContent(f, content);
          }
        } catch {
          // ignore unreadable attachments
        }
      }

      subagent.onToolStart = (name: unknown, input: unknown) => {
        const action = toolActivityLabel(String(name), input);
        recordSubagentStep(subId, action);
        updateSubagentTool(subId, action);
      };

      subagent.onToolEnd = () => {
        updateSubagentTool(subId, undefined);
      };

      const rounds = ROLE_POLICIES[resolvedRole].maxToolCalls ?? DEFAULT_SUBAGENT_ROUNDS;
      // The text the specialist streams is kept for whoever opens it; it never enters the parent's context.
      const watch = BaseCallbackHandler.fromMethods({
        handleLLMNewToken(token: string) {
          appendSubagentText(subId, token);
        },
      });
      const report = await runToReport(subagent, task, rounds, { signal, callbacks: [watch] });
      recordSubagentReport(subId, report);
      markSubagentDone(subId);

      return `[OK] Specialist (${resolvedRole}) finished.\n\n${report}`;
    } catch (e: any) {
      markSubagentError(subId);
      if (signal?.aborted) return `[STOPPED] The specialist (${resolvedRole}) was stopped before it finished.`;
      return `[ERROR] Specialist execution failed: ${e.message || e}`;
    } finally {
      release?.();
    }
  }
}
