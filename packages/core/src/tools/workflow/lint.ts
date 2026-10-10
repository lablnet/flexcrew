import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { defaultLintCommand } from '../../utils/projectRunner.js';
import { formatWorkflowCommandResult } from '../../execution/toolContext.js';
import { runKeepingLongCommand } from './longCommand.js';

const lintSchema = z.object({
  timeout_seconds: z.number().optional().describe('Command timeout in seconds, defaults to 120'),
});

export class LintTool extends CoreTool<typeof lintSchema> {
  name = 'lint';
  description =
    'Run the project linter (package.json lint script or eslint).';
  schema = lintSchema;

  async _call({ timeout_seconds = 120 }: z.infer<typeof lintSchema>): Promise<string> {
    const command = defaultLintCommand(this.workspace.root);
    if (!command) {
      return '[ERROR] No lint command detected. Add a "lint" script or eslint config.';
    }

    const [approved, message] = await requestApproval('shell', command);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Lint was denied.'}`;
    }

    const { result, moved } = await runKeepingLongCommand(command, this.workspace, timeout_seconds);
    if (moved) return moved;
    const summary = result.exitCode === 0 ? 'Lint passed' : 'Lint failed';
    return formatWorkflowCommandResult(summary, command, result);
  }
}