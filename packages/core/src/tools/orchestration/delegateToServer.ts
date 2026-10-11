/**
 * Orchestration tool: hand a task on a saved remote machine to the Server agent.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runDelegation } from '../../services/agent/delegation.js';
import { getServerMachines } from '../../services/server/machines.js';
import { untrustedPageContent } from '../../services/agent/untrustedContent.js';
import { DELEGATE_TO_SERVER_TOOL_DESCRIPTION } from '../../prompts/tools/orchestration/delegateToServer.js';

const schema = z.object({
  machine: z.string().optional().describe('The saved machine, by name. Leave out to list the saved machines.'),
  task: z.string().optional().describe('What the Server agent should do there and what to report back'),
});

/** Tool rounds the Server helper gets: an investigation reads several logs and files before it answers. */
const SERVER_HELPER_ROUNDS = 40;

/**
 * Runs a Server helper on a saved machine (`docs/server-agent.md`). The host provides the machines
 * (`setServerMachines`); the helper works only there, starts in Ask mode and asks before every change.
 */
export class DelegateToServerTool extends CoreTool<typeof schema> {
  name = 'delegate_to_server';
  description = DELEGATE_TO_SERVER_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ machine, task }: z.infer<typeof schema>): Promise<string> {
    const machines = getServerMachines();
    const saved = machines ? await machines.list() : [];
    if (!saved.length) return '[ERROR] No remote machines are saved. The user can add one under Remote machines (SSH, WSL) in the command palette.';
    const names = saved.map(entry => entry.name).join(', ');
    if (!machine?.trim()) return `Saved machines: ${names}.`;
    if (!task?.trim()) return '[ERROR] Say what the Server agent should do (task).';
    let target;
    try {
      target = await machines!.resolve(machine);
    } catch (error) {
      return `[ERROR] ${error instanceof Error ? error.message : String(error)} Saved machines: ${names}.`;
    }
    const answer = await runDelegation({ role: 'server', task, workspace: this.workspace, machine: target, maxToolCalls: SERVER_HELPER_ROUNDS });
    // Refusals and errors are FlexCrew's own words; a reply is the helper's report of what it read there.
    return answer.startsWith('[') && !answer.startsWith('[Delegated') ? answer : untrustedPageContent(`Server agent on ${target.connection.name}`, answer);
  }
}
