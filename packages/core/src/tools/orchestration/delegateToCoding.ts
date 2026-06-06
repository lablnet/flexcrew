/**
 * Orchestration tool: delegate a coding task to a Coding specialist.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runDelegation } from '../../services/agent/delegation.js';
import { DELEGATE_TO_CODING_TOOL_DESCRIPTION } from '../../prompts/tools/orchestration/delegateToCoding.js';

const schema = z.object({
  task: z.string().describe('Coding task for the Coding specialist'),
  files: z.array(z.string()).optional(),
});

/**
 * Delegates code, test, and git tasks to an ephemeral Coding subagent.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DelegateToCodingTool extends CoreTool<typeof schema> {
  name = 'delegate_to_coding';
  description = DELEGATE_TO_CODING_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ task, files = [] }: z.infer<typeof schema>): Promise<string> {
    return runDelegation({ role: 'coding', task, files, workspace: this.workspace });
  }
}
