import { z } from 'zod';

import { DELEGABLE_ROLES } from '../../agent/delegableRoles.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { approveHandoff, runDelegation } from '../../services/agent/delegation.js';
import { CoreTool } from '../base.js';

const schema = z.object({
  agent: z.enum(DELEGABLE_ROLES).describe('Specialist to run the task'),
  task: z.string().min(1).describe('Complete, self-contained task description (the specialist sees no chat history)'),
  files: z.array(z.string()).optional().describe('Workspace files to attach'),
  skills: z.array(z.string()).optional().describe('Skill names the specialist should load first'),
});

/**
 * Generic delegation: run a task in an isolated specialist and get its answer back.
 * The caller stays in control; use `switch_agent` to change who talks to the user.
 */
export class DelegateToAgentTool extends CoreTool<typeof schema> {
  name = 'delegate_to_agent';
  description =
    'Delegate a self-contained task to another agent (coding, cowork, research, review, test-runner, chat) and receive its result. Use when the task needs tools you lack or an isolated context. Handing work to a more privileged agent asks the user for approval. Subagents cannot delegate.';
  schema = schema;

  async _call({ agent, task, files, skills }: z.infer<typeof schema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent) return '[ERROR] No primary agent context.';
    if (parent.agent.config.isSubagent) {
      return '[ERROR] Subagents cannot delegate further. Finish the task or report back.';
    }
    if (agent === parent.role) {
      return `[ERROR] You already are the ${agent} agent; do the task yourself.`;
    }

    const refusal = await approveHandoff(parent.role, agent, task.slice(0, 200));
    if (refusal) return refusal;

    return runDelegation({ role: agent, task, files, skills, workspace: this.workspace });
  }
}
