import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { WAKE_ME_LATER_TOOL_DESCRIPTION } from '../../prompts/tools/task/wakeUps.js';
import { hostWakesChats } from '../../services/agent/backgroundWork.js';
import { WAKE_UP_LIMITS, scheduleWakeUp } from '../../services/agent/wakeUps.js';
import { owningSessionName } from '../../utils/sessionNames.js';

const wakeMeLaterSchema = z.object({
  minutes: z.number().describe(`How long to wait, ${WAKE_UP_LIMITS.minMinutes} to ${WAKE_UP_LIMITS.maxMinutes} minutes.`),
  note: z.string().describe('A note to yourself: what to check when you are woken and what to do with the result. It is all you will have then.'),
});

/** Lets a primary agent ask to be woken after a delay (`services/agent/wakeUps.ts`). */
export class WakeMeLaterTool extends CoreTool<typeof wakeMeLaterSchema> {
  name = 'wake_me_later';
  description = WAKE_ME_LATER_TOOL_DESCRIPTION;
  schema = wakeMeLaterSchema;

  async _call({ minutes, note }: z.infer<typeof wakeMeLaterSchema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent || parent.agent.config.isSubagent) return '[DENIED] Only the chat\'s own agent can ask to be woken later.';
    // Without a host that starts a turn for the chat, the wake-up would never be told.
    if (!hostWakesChats()) return '[ERROR] This host cannot wake you later. Tell the user what to check and when.';
    const result = scheduleWakeUp({ owner: owningSessionName(parent.agent), minutes, note });
    if (!result.ok) return `[ERROR] ${result.reason}`;
    return `[OK] You will be woken in ${minutes} minute${minutes === 1 ? '' : 's'} with your note (${result.id}).${result.replaced ? ' It replaces the wake-up you had set before.' : ''} Tell the user what you are waiting for and end your turn now.`;
  }
}
