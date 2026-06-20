import { mentionsProtectedSkillPath, redactSkillText } from '../../services/skills/SkillProtection.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { formatCommandResult } from '../../execution/executionRouter.js';
import { executeToolCommand, resolveToolAgentConfig } from '../../execution/toolContext.js';

const runShellSchema = z.object({
  network: z.boolean().optional().describe('Request internet for this VM command; requires explicit user approval. Defaults to offline.'),
  command: z.string().describe('Shell command to execute'),
  timeout: z.number().optional().describe('Command timeout in seconds, defaults to 30'),
});

export class RunShellTool extends CoreTool<typeof runShellSchema> {
  name = 'run_shell';
  description =
    'Execute a shell command. In Cowork mode commands run in an isolated VM. In Build mode they run on the host with approval. VM internet is off by default; set network=true to request user approval for this command.';
  schema = runShellSchema;

  async _call({ command, timeout = 30, network = false }: z.infer<typeof runShellSchema>): Promise<string> {
    const ws = this.workspace;
    if (mentionsProtectedSkillPath(command, ws.root)) return '[ERROR] General shell tools cannot access private skill packages.';
    const config = resolveToolAgentConfig(ws);

    if (config.agentMode !== 'cowork' && config.role !== 'cowork') {
      const [approved, message] = await requestApproval('shell', command);
      if (!approved) {
        return `[DENIED BY USER] ${message || 'Shell command execution was denied.'}`;
      }
    }

    if (network) {
      // Reuse the explicit VM-network gate: Act mode and subagents cannot bypass it.
      const [approved, message] = await requestApproval('skill_network',
        `Allow internet access for this VM command? It may send workspace data to external services and reach the local network.\n${command}`);
      if (!approved) return `[DENIED BY USER] ${message || 'VM internet access was denied.'}`;
    }
    const result = await executeToolCommand(command, ws, timeout, undefined, network);
    if (result.tier === 'vm-unavailable') {
      return result.stderr;
    }
    return redactSkillText(formatCommandResult(command, result));
  }
}