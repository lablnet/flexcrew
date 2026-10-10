/**
 * `load_tools`: brings connector and plugin tools that are listed by name only into the model's
 * tool list. The rules are in `services/tools/deferredTools.ts`; the graph builder adds this tool
 * only while an agent has deferred tools.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { DEFERRED_TOOL_LIMITS, LOAD_TOOLS_TOOL_NAME, describeLoadResult, loadDeferredTools } from '../../services/tools/deferredTools.js';

const loadToolsSchema = z.object({
  names: z.array(z.string().max(200)).min(1).max(DEFERRED_TOOL_LIMITS.namesPerCall).describe('Exact names from "Tools you can load".'),
});

export class LoadToolsTool extends CoreTool<typeof loadToolsSchema> {
  name = LOAD_TOOLS_TOOL_NAME;
  description =
    'Load connector or plugin tools listed under "Tools you can load" so you can call them. Give their exact names. Loaded tools can be called from your next step and stay loaded for this chat. Loading a tool does not run it and needs no approval; using it is checked as usual.';
  schema = loadToolsSchema;

  async _call({ names }: z.infer<typeof loadToolsSchema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent) return '[ERROR] No agent is running this tool.';
    return describeLoadResult(loadDeferredTools(parent.agent, names));
  }
}

export const loadToolsTool = new LoadToolsTool();
