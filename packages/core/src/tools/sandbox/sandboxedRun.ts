import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { DEFAULT_AGENT_CONFIG } from '../../agent/constants.js';
import { executeCommand, formatCommandResult } from '../../execution/executionRouter.js';
import { AgentConfig } from '../../types/core.js';

const sandboxedRunSchema = z.object({
  command: z.string().describe('The shell command to execute in the sandbox'),
  timeout: z.number().optional().describe('Timeout in seconds, defaults to 30'),
});

export class SandboxedRunTool extends CoreTool<typeof sandboxedRunSchema> {
  name = 'sandboxed_run';
  description =
    'Execute a shell command in an isolated environment (Docker or VM). Preferred for Cowork scripts and untrusted code.';
  schema = sandboxedRunSchema;

  async _call({ command, timeout = 30 }: z.infer<typeof sandboxedRunSchema>): Promise<string> {
    const ws = this.workspace;
    const parent = getParentAgentContext();
    const base: AgentConfig = parent?.agent.config ?? {
      ...DEFAULT_AGENT_CONFIG,
      projectRoot: ws.root,
    };
    const config: AgentConfig = {
      ...base,
      executionTier: base.executionTier ?? 'docker',
    };

    const result = await executeCommand(command, ws.root, config, timeout);
    return formatCommandResult(command, result);
  }
}