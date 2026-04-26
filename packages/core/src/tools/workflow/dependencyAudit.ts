import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { defaultAuditCommand } from '../../utils/projectRunner.js';
import {
  executeToolCommand,
  formatWorkflowCommandResult,
} from '../../execution/toolContext.js';

const dependencyAuditSchema = z.object({
  timeout_seconds: z.number().optional().describe('Command timeout in seconds, defaults to 120'),
});

export class DependencyAuditTool extends CoreTool<typeof dependencyAuditSchema> {
  name = 'dependency_audit';
  description =
    'Run a dependency security audit (npm audit, pnpm audit, yarn npm audit, bun audit).';
  schema = dependencyAuditSchema;

  async _call({ timeout_seconds = 120 }: z.infer<typeof dependencyAuditSchema>): Promise<string> {
    const command = defaultAuditCommand(this.workspace.root);
    if (!command) {
      return '[ERROR] No package manager detected. dependency_audit requires package.json.';
    }

    const [approved, message] = await requestApproval('shell', command);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Audit was denied.'}`;
    }

    const result = await executeToolCommand(command, this.workspace, timeout_seconds);
    const summary = result.exitCode === 0 ? 'Audit completed' : 'Audit reported issues';
    return formatWorkflowCommandResult(summary, command, result);
  }
}