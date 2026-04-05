import { z } from 'zod';
import { CoreTool } from './base.js';
import { CodingAgent } from '../core/agent.js';
import { Workspace } from '../core/workspace.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

let _parentAgent: CodingAgent | null = null;

export function setParentAgent(agent: CodingAgent): void {
  _parentAgent = agent;
}

const spawnSubagentSchema = z.object({
  task: z.string().describe('The detailed subtask description for the child agent'),
  files: z.array(z.string()).optional().describe('Optional list of workspace files to load into the child agent\'s context initially')
});

export class SpawnSubagentTool extends CoreTool<typeof spawnSubagentSchema> {
  name = 'spawn_subagent';
  description = 'Spawn a parallel child agent to execute a subtask, compile research, or run a tests runner, and return a report to the main context.';
  schema = spawnSubagentSchema;

  async _call({ task, files = [] }: z.infer<typeof spawnSubagentSchema>): Promise<string> {
    const ws = this.workspace;
    if (!_parentAgent) {
      return '[ERROR] Subagents subsystem is not fully configured.';
    }

    try {
      // Create a subagent inheriting the parent's configuration
      const subagent = new CodingAgent(_parentAgent.config, ws);
      
      // Pre-attach files if requested
      for (const f of files) {
        try {
          const content = ws.readFile(f);
          if (!content.startsWith('[ERROR]')) {
            subagent.attachFileContent(f, content);
          }
        } catch (err) {
          // ignore
        }
      }

      // Run subagent
      await subagent.invoke(task, undefined, 15);
      const output = subagent.getLastAiContent();
      
      return `[OK] Subagent successfully finished task. Report:\n\n${output || '(No details provided)'}`;
    } catch (e: any) {
      return `[ERROR] Subagent execution failed: ${e.message || e}`;
    }
  }
}

export const spawnSubagentTool = new SpawnSubagentTool();

export const SUBAGENT_TOOLS = [spawnSubagentTool];
