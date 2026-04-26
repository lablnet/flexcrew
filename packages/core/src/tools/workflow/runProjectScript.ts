import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import {
  buildPackageScriptCommand,
  readPackageScripts,
} from '../../utils/projectRunner.js';
import {
  executeToolCommand,
  formatWorkflowCommandResult,
} from '../../execution/toolContext.js';

const runProjectScriptSchema = z.object({
  script: z.string().describe('Script name from package.json (e.g. dev, build, test) or Makefile target'),
  timeout_seconds: z.number().optional().describe('Command timeout in seconds, defaults to 120'),
});

export class RunProjectScriptTool extends CoreTool<typeof runProjectScriptSchema> {
  name = 'run_project_script';
  description =
    'Run a package.json script using the detected package manager (pnpm/yarn/npm/bun), ' +
    'or a Makefile target when no matching script exists.';
  schema = runProjectScriptSchema;

  async _call({
    script,
    timeout_seconds = 120,
  }: z.infer<typeof runProjectScriptSchema>): Promise<string> {
    const root = this.workspace.root;
    const pkg = readPackageScripts(root);

    let command: string;
    if (pkg?.scripts[script]) {
      command = buildPackageScriptCommand(pkg.manager, script);
    } else if (pkg) {
      return `[ERROR] Script "${script}" not found in package.json. Use list_project_scripts to see available scripts.`;
    } else {
      command = `make ${script}`;
    }

    const [approved, message] = await requestApproval('shell', command);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Command execution was denied.'}`;
    }

    const result = await executeToolCommand(command, this.workspace, timeout_seconds);
    return formatWorkflowCommandResult(`Ran script "${script}"`, command, result);
  }
}