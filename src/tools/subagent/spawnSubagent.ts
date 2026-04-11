import { z } from 'zod';
import { CoreTool } from '../base.js';
import { CodingAgent } from '../../agent/CodingAgent.js';
import {
  resetSubagentStatus,
  setSubagentDone,
  setSubagentError,
  setSubagentRunning,
} from '../../services/subagentStatus.js';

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
      resetSubagentStatus();
      setSubagentRunning(task);
      const subagent = new CodingAgent(_parentAgent.config, ws);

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

      await subagent.invoke(task, undefined, 15);
      const output = subagent.getLastAiContent();
      setSubagentDone();

      return `[OK] Subagent successfully finished task. Report:\n\n${output || '(No details provided)'}`;
    } catch (e: any) {
      setSubagentError();
      return `[ERROR] Subagent execution failed: ${e.message || e}`;
    }
  }
}
