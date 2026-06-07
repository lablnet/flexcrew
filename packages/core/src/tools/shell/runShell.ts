import { mentionsProtectedSkillPath, redactSkillText } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { formatCommandResult } from '../../execution/executionRouter.js';
import { executeToolCommand, resolveToolAgentConfig } from '../../execution/toolContext.js';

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
    if (mentionsProtectedSkillPath(command, ws.root)) return '[ERROR] General shell tools cannot access private skill packages.';
    const config = resolveToolAgentConfig(ws);

    if (config.agentMode !== 'cowork' && config.role !== 'cowork') {
      const [approved, message] = await requestApproval('shell', command);
      if (!approved) {
        return `[DENIED BY USER] ${message || 'Shell command execution was denied.'}`;
      }
    }

    const result = await executeToolCommand(command, ws, timeout);
    if (result.tier === 'vm-unavailable') {
      return result.stderr;
    }
    return redactSkillText(formatCommandResult(command, result));
  }
}