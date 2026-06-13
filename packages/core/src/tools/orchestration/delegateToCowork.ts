/**
 * Orchestration tool: delegate a knowledge-work task to a Cowork specialist.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runDelegation } from '../../services/agent/delegation.js';
import { DELEGATE_TO_COWORK_TOOL_DESCRIPTION } from '../../prompts/tools/orchestration/delegateToCowork.js';

const schema = z.object({
  task: z.string().describe('Knowledge-work task for the Cowork specialist'),
  files: z.array(z.string()).optional(),
});

/**
 * Delegates non-coding tasks to an ephemeral Cowork subagent.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DelegateToCoworkTool extends CoreTool<typeof schema> {
  name = 'delegate_to_cowork';
  description = DELEGATE_TO_COWORK_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ task, files = [] }: z.infer<typeof schema>): Promise<string> {
    return runDelegation({ role: 'cowork', task, files, workspace: this.workspace });
  }
}
