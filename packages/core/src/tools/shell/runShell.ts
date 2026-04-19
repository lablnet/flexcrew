import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/approval.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { DEFAULT_AGENT_CONFIG } from '../../agent/constants.js';
import { executeCommand, formatCommandResult } from '../../execution/executionRouter.js';
import { AgentConfig } from '../../types/core.js';

const runShellSchema = z.object({
  command: z.string().describe('Shell command to execute'),
  timeout: z.number().optional().describe('Command timeout in seconds, defaults to 30'),
});

export class RunShellTool extends CoreTool<typeof runShellSchema> {
  name = 'run_shell';
  description =
    'Execute a shell command. In Cowork mode commands run in an isolated VM. In Build mode they run on the host with approval.';
  schema = runShellSchema;

  async _call({ command, timeout = 30 }: z.infer<typeof runShellSchema>): Promise<string> {
    const ws = this.workspace;
    const parent = getParentAgentContext();
    const config: AgentConfig = parent?.agent.config ?? {
      ...DEFAULT_AGENT_CONFIG,
      projectRoot: ws.root,
    };

    if (config.agentMode !== 'cowork' && config.role !== 'cowork') {
      const [approved, message] = await requestApproval('shell', command);
      if (!approved) {
        return `[DENIED BY USER] ${message || 'Shell command execution was denied.'}`;
      }
    }

    const result = await executeCommand(command, ws.root, config, timeout);
    if (result.tier === 'vm-unavailable') {
      return result.stderr;
    }
    return formatCommandResult(command, result);
  }
}