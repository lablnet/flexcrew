import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { defaultTypecheckCommand } from '../../utils/projectRunner.js';
import {
  executeToolCommand,
  formatWorkflowCommandResult,
} from '../../execution/toolContext.js';

const typecheckSchema = z.object({
  timeout_seconds: z.number().optional().describe('Command timeout in seconds, defaults to 120'),
});

export class TypecheckTool extends CoreTool<typeof typecheckSchema> {
  name = 'typecheck';
  description =
    'Run the project type checker (tsc --noEmit, package.json typecheck script, or mypy).';
  schema = typecheckSchema;

  async _call({ timeout_seconds = 120 }: z.infer<typeof typecheckSchema>): Promise<string> {
    const command = defaultTypecheckCommand(this.workspace.root);
    if (!command) {
      return '[ERROR] No typecheck command detected. Add a "typecheck" script or tsconfig.json.';
    }

    const [approved, message] = await requestApproval('shell', command);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Typecheck was denied.'}`;
    }

    const result = await executeToolCommand(command, this.workspace, timeout_seconds);
    const summary = result.exitCode === 0 ? 'Typecheck passed' : 'Typecheck failed';
    return formatWorkflowCommandResult(summary, command, result);
  }
}