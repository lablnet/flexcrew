import { z } from 'zod';

import { switchAgentMode } from '../../agent/modeSwitch.js';
import { SWITCHABLE_MODES } from '../../agent/switchableModes.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { inferRoleFromMode } from '../../agent/roles.js';
import { approveHandoff } from '../../services/agent/delegation.js';
import { CoreTool } from '../base.js';

const schema = z.object({
  mode: z.enum(SWITCHABLE_MODES).describe('Target mode: build (coding), cowork, or chat'),
  reason: z.string().min(1).describe('Why the rest of the task belongs to that agent (shown to the user)'),
});

/**
 * Hands the live conversation to another agent. History is kept; the new
 * toolset and prompt apply from the next turn, so the caller should end its
 * turn after switching.
 */
export class SwitchAgentTool extends CoreTool<typeof schema> {
  name = 'switch_agent';
  description =
    'Switch this conversation to another agent mode (build, cowork, chat) when the remaining work belongs there. Switching to a more privileged agent asks the user first. The change takes effect on the next turn: after calling this, briefly tell the user what was switched and why, then stop.';
  schema = schema;

  async _call({ mode, reason }: z.infer<typeof schema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent) return '[ERROR] No primary agent context.';
    if (parent.agent.config.isSubagent) return '[ERROR] Subagents cannot switch agents.';

    const target = mode;
    const targetRole = inferRoleFromMode(target);
    if (targetRole === parent.role) return `[ERROR] Already in ${mode} mode.`;

    const refusal = await approveHandoff(parent.role, targetRole, reason);
    if (refusal) return refusal;

    switchAgentMode(parent.agent, target);
    return `[Switched to ${mode} mode (${targetRole})] Reason: ${reason}\nThe new agent's tools apply from the next turn. Tell the user the switch happened and what comes next, then end your turn.`;
  }
}
