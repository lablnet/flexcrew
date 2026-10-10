import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import {
  buildPackageScriptCommand,
  readPackageScripts,
} from '../../utils/projectRunner.js';
import { formatWorkflowCommandResult } from '../../execution/toolContext.js';
import { runKeepingLongCommand, startInBackground } from './longCommand.js';

const runProjectScriptSchema = z.object({
  script: z.string().describe('Script name from package.json (e.g. dev, build, test) or Makefile target'),
  timeout_seconds: z.number().optional().describe('Command timeout in seconds, defaults to 120. On this computer, a script still running then continues in the background and you are told when it ends.'),
  run_in_background: z.boolean().optional().describe('Start the script and return at once (a dev server, a watcher, a long build). You are told when it ends. Only for scripts that run on this computer.'),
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
    run_in_background = false,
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

    if (run_in_background) return startInBackground(command, this.workspace);
    const { result, moved } = await runKeepingLongCommand(command, this.workspace, timeout_seconds);
    if (moved) return moved;
    return formatWorkflowCommandResult(`Ran script "${script}"`, command, result);
  }
}