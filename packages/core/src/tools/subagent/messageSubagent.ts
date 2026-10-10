/**
 * Subagent tool: ask a specialist that has already reported a follow-up. It keeps the context of
 * its earlier work, so the follow-up costs far less than a new specialist that starts from nothing.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { MESSAGE_SUBAGENT_TOOL_DESCRIPTION, subagentFollowUp } from '../../prompts/tools/orchestration/spawnSubagent.js';
import { getSubagentEntriesFor, registerSubagent } from '../../services/agent/subagentRegistry.js';
import { keptSpecialist, keptSpecialistIds } from '../../services/agent/subagentSessions.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { hostWakesChats } from '../../services/agent/backgroundWork.js';
import { runSpecialistInBackground, runSpecialistNow, type SpecialistJob } from './specialistRun.js';

const messageSubagentSchema = z.object({
  id: z.string().max(80).describe('The id of the specialist, as given when it was started or when it reported (for example "sub-1712345678901-ab12c").'),
  message: z.string().describe('The follow-up. The specialist remembers its earlier task and what it found, but still sees nothing of this conversation.'),
  run_in_background: z.boolean().optional().describe('Return at once instead of waiting for the answer. You are told when it finishes.'),
});

/**
 * Sends a follow-up to one of the calling chat's finished specialists and returns its answer.
 * Another chat's specialist, and one no longer kept, look exactly like a missing one.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class MessageSubagentTool extends CoreTool<typeof messageSubagentSchema> {
  name = 'message_subagent';
  description = MESSAGE_SUBAGENT_TOOL_DESCRIPTION;
  schema = messageSubagentSchema;

  async _call({ id, message, run_in_background = false }: z.infer<typeof messageSubagentSchema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent) return '[ERROR] Subagent subsystem is not configured (no primary agent).';
    if (parent.agent.config.isSubagent) return '[DENIED] A subagent cannot message subagents. Do the task yourself and report back.';
    if (!message.trim()) return '[ERROR] The follow-up message is empty.';

    const owner = owningSessionName(parent.agent);
    const entry = getSubagentEntriesFor(owner).find((candidate) => candidate.id === id);
    if (entry && (entry.phase === 'running' || entry.phase === 'idle')) {
      return `[BUSY] Specialist ${id} is still working. You will be told when it finishes; send the follow-up after that.`;
    }
    const specialist = keptSpecialist(owner, id);
    if (!specialist) {
      const known = keptSpecialistIds(owner);
      return `[ERROR] No specialist ${id} can be messaged. ${known.length ? `These can: ${known.join(', ')}.` : 'None of this chat\'s specialists is kept any more.'} Start a new one with spawn_subagent and give it the full context.`;
    }

    registerSubagent(id, specialist.role, message, { label: specialist.title, waiting: true, background: run_in_background });
    const job: SpecialistJob = {
      id,
      owner,
      role: specialist.role,
      title: specialist.title,
      rounds: specialist.rounds,
      prompt: subagentFollowUp(message, specialist.rounds),
      agent: () => specialist.agent,
      finish: specialist.finish,
    };
    // A host that cannot tell the agent later (the CLI) waits for the report instead.
    return run_in_background && hostWakesChats() ? runSpecialistInBackground(job) : runSpecialistNow(job);
  }
}
