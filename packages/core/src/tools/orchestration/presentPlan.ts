/**
 * Orchestration tool: the way out of Plan mode. Shows the plan to the user and, only when they
 * approve, switches the chat to the mode they chose.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { getQAHandler } from '../../services/agent/qa.js';
import { changePermissionMode } from '../../services/agent/permissionMode.js';
import { PRESENT_PLAN_TOOL_DESCRIPTION } from '../../prompts/tools/orchestration/presentPlan.js';
import type { PermissionMode } from '../../types/agent.js';

export const PRESENT_PLAN_TOOL_NAME = 'present_plan';

export const MAX_PLAN_CHARS = 20_000;

const QUESTION_ID = 'plan';

/** The choices shown under a plan, and the mode each one leads to (null keeps Plan mode). */
export const PLAN_CHOICES: ReadonlyArray<{ label: string; mode: PermissionMode | null }> = [
  { label: 'Approve, and accept file edits without asking', mode: 'accept-edits' },
  { label: 'Approve, and ask before each change', mode: 'ask' },
  { label: 'Keep planning', mode: null },
];

const schema = z.object({
  plan: z.string().min(1).max(MAX_PLAN_CHARS).describe('The plan, as Markdown'),
});

export class PresentPlanTool extends CoreTool<typeof schema> {
  name = PRESENT_PLAN_TOOL_NAME;
  description = PRESENT_PLAN_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ plan }: z.infer<typeof schema>): Promise<string> {
    const agent = getParentAgentContext()?.agent;
    if (!agent) return '[ERROR] No primary agent context.';
    // Only the chat's own agent may end Plan mode; a helper agent never decides for the user.
    if (agent.config.isSubagent) return '[ERROR] present_plan is available to the primary agent only.';
    if (agent.config.permissionMode !== 'plan') {
      return '[INFO] Plan mode is off, so no approval is needed. Carry on with the work.';
    }
    const ask = getQAHandler();
    if (!ask) {
      return '[ERROR] present_plan needs an interactive app to show the plan. Write the plan in your reply and wait for the user to answer.';
    }

    let answer: string | undefined;
    try {
      const answers = await ask([
        { id: QUESTION_ID, question: 'Approve this plan?', detail: plan.trim(), options: PLAN_CHOICES.map(choice => choice.label) },
      ]);
      answer = answers?.[QUESTION_ID];
    } catch {
      answer = undefined;
    }
    // Anything but an exact, known approval (cancelled, closed, unexpected text) keeps Plan mode.
    const choice = PLAN_CHOICES.find(option => option.label === answer);
    if (!choice?.mode) {
      return '[PLAN NOT APPROVED] The user wants to keep planning. Plan mode stays on. Ask what they want changed, or revise the plan and present it again.';
    }
    // The user may have left Plan mode themselves while the plan was shown; their choice stands.
    if (agent.config.permissionMode !== 'plan') {
      return '[PLAN APPROVED] The user approved the plan. Carry it out now.';
    }
    changePermissionMode(agent, choice.mode);
    return choice.mode === 'accept-edits'
      ? '[PLAN APPROVED] Plan mode is off. File edits are now applied without asking; commands still ask. Carry out the plan now.'
      : '[PLAN APPROVED] Plan mode is off. Each change will ask the user first. Carry out the plan now.';
  }
}
