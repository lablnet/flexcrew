/**
 * Subagent tool: spawn a specialist agent to execute an isolated subtask.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { createSubagent } from '../../agent/factory.js';
import { AgentRole } from '../../types/agent.js';
import { ROLE_POLICIES } from '../../agent/roles.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  updateSubagentTool,
} from '../../services/agent/subagentRegistry.js';
import { toolActivityLabel } from '../../utils/toolResult.js';
import { SPAWN_SUBAGENT_TOOL_DESCRIPTION } from '../../prompts/tools/orchestration/spawnSubagent.js';

const spawnSubagentSchema = z.object({
  task: z.string().describe('The detailed subtask description for the child agent'),
  role: z
    .enum(['coding', 'cowork', 'research', 'review', 'test-runner'])
    .optional()
    .describe('Specialist role. Defaults to coding in Build mode, cowork in Cowork mode.'),
  files: z
    .array(z.string())
    .optional()
    .describe("Optional workspace files to preload into the specialist's context"),
});

/**
 * Spawns a role-specific subagent, runs its task, and returns the specialist report.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class SpawnSubagentTool extends CoreTool<typeof spawnSubagentSchema> {
  name = 'spawn_subagent';
  description = SPAWN_SUBAGENT_TOOL_DESCRIPTION;
  schema = spawnSubagentSchema;

  async _call({
    task,
    role,
    files = [],
  }: z.infer<typeof spawnSubagentSchema>): Promise<string> {
    const ws = this.workspace;
    const parent = getParentAgentContext();
    if (!parent) {
      return '[ERROR] Subagent subsystem is not configured (no primary agent).';
    }

    const resolvedRole: AgentRole =
      role ??
      (parent.agentMode === 'cowork' ? 'cowork' : 'coding');

    const subId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    try {
      registerSubagent(subId, resolvedRole, task);
      const subagent = createSubagent(parent.agent.config, resolvedRole, ws);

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

      const maxCalls = ROLE_POLICIES[resolvedRole].maxToolCalls ?? 15;

      subagent.onToolStart = (name: unknown, input: unknown) => {
        const action = toolActivityLabel(String(name), input);
        updateSubagentTool(subId, action);
      };

      subagent.onToolEnd = () => {
        updateSubagentTool(subId, undefined);
      };

      await subagent.invoke(task, undefined, maxCalls);
      const output = subagent.getLastAiContent();
      markSubagentDone(subId);

      return `[OK] Specialist (${resolvedRole}) finished.\n\n${output || '(No details provided)'}`;
    } catch (e: any) {
      markSubagentError(subId);
      return `[ERROR] Specialist execution failed: ${e.message || e}`;
    }
  }
}