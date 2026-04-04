import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { CodingAgent } from '../core/agent.js';
import { Workspace } from '../core/workspace.js';

let _workspace: Workspace | null = null;
let _parentAgent: CodingAgent | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

export function setParentAgent(agent: CodingAgent): void {
  _parentAgent = agent;
}

export const spawnSubagentTool = tool(
  async ({ task, files = [] }) => {
    if (!_workspace || !_parentAgent) {
      return '[ERROR] Subagents subsystem is not fully configured.';
    }

    try {
      // Create a subagent inheriting the parent's configuration
      const subagent = new CodingAgent(_parentAgent.config, _workspace);
      
      // Pre-attach files if requested
      for (const f of files) {
        try {
          const content = _workspace.readFile(f);
          if (!content.startsWith('[ERROR]')) {
            subagent.attachFileContent(f, content);
          }
        } catch (err) {
          // ignore
        }
      }

      // Run subagent
      const res = await subagent.invoke(task, undefined, 15);
      const output = subagent.getLastAiContent();
      
      return `[OK] Subagent successfully finished task. Report:\n\n${output || '(No details provided)'}`;
    } catch (e: any) {
      return `[ERROR] Subagent execution failed: ${e.message || e}`;
    }
  },
  {
    name: 'spawn_subagent',
    description: 'Spawn a parallel child agent to execute a subtask, compile research, or run a tests runner, and return a report to the main context.',
    schema: z.object({
      task: z.string().describe('The detailed subtask description for the child agent'),
      files: z.array(z.string()).optional().describe('Optional list of workspace files to load into the child agent\'s context initially')
    })
  }
);

export const SUBAGENT_TOOLS = [spawnSubagentTool];
