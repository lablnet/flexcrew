/**
 * Orchestration tool: delegate a knowledge-work task to a Cowork specialist.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { createSubagent } from '../../agent/factory.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  updateSubagentTool,
} from '../../services/agent/subagentRegistry.js';
import { toolActivityLabel } from '../../utils/toolResult.js';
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
    const parent = getParentAgentContext();
    if (!parent) return '[ERROR] No primary agent context.';

    const subId = `cowork-${Date.now()}`;
    try {
      registerSubagent(subId, 'cowork', task);
      const sub = createSubagent(parent.agent.config, 'cowork', this.workspace);
      for (const f of files) {
        const content = this.workspace.readFile(f);
        if (!content.startsWith('[ERROR]')) sub.attachFileContent(f, content);
      }
      sub.onToolStart = (name: unknown, input: unknown) => {
        const action = toolActivityLabel(String(name), input);
        updateSubagentTool(subId, action);
      };

      sub.onToolEnd = () => {
        updateSubagentTool(subId, undefined);
      };

      await sub.invoke(task, undefined, 20);
      const output = sub.getLastAiContent();
      markSubagentDone(subId);
      return `[Delegated to Cowork]\n\n${output || '(No output)'}`;
    } catch (e: any) {
      markSubagentError(subId);
      return `[ERROR] Cowork delegation failed: ${e.message || e}`;
    }
  }
}