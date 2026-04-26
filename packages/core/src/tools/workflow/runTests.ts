import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { defaultTestCommand } from '../../utils/projectRunner.js';
import {
  executeToolCommand,
  formatWorkflowCommandResult,
} from '../../execution/toolContext.js';

const runTestsSchema = z.object({
  timeout_seconds: z.number().optional().describe('Command timeout in seconds, defaults to 300'),
});

export class RunTestsTool extends CoreTool<typeof runTestsSchema> {
  name = 'run_tests';
  description =
    'Run the project test suite using the detected test command (package.json test script, cargo test, go test, etc.).';
  schema = runTestsSchema;

  async _call({ timeout_seconds = 300 }: z.infer<typeof runTestsSchema>): Promise<string> {
    const command = defaultTestCommand(this.workspace.root);
    if (!command) {
      return '[ERROR] No test command detected. Add a "test" script to package.json or use run_shell.';
    }

    const [approved, message] = await requestApproval('shell', command);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Test execution was denied.'}`;
    }

    const result = await executeToolCommand(command, this.workspace, timeout_seconds);
    const summary = result.exitCode === 0 ? 'Tests passed' : 'Tests failed';
    return formatWorkflowCommandResult(summary, command, result);
  }
}