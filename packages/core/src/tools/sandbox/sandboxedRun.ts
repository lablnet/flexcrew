import { z } from 'zod';
import { CoreTool } from '../base.js';
import { formatCommandResult } from '../../execution/executionRouter.js';
import { executeToolCommand, resolveToolAgentConfig } from '../../execution/toolContext.js';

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
    const base = resolveToolAgentConfig(ws);

    const result = await executeToolCommand(command, ws, timeout, {
      executionTier: base.executionTier ?? 'docker',
    });
    return formatCommandResult(command, result);
  }
}