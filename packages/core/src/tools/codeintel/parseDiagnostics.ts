import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import {
  defaultLintCommand,
  defaultTypecheckCommand,
} from '../../utils/projectRunner.js';
import {
  formatDiagnostics,
  parseEslintJson,
  parseTscOutput,
} from '../../utils/codeIntel.js';
import { executeToolCommand } from '../../execution/toolContext.js';

const parseDiagnosticsSchema = z.object({
  source: z.enum(['typecheck', 'lint', 'auto']).optional().describe('Diagnostic source, defaults to auto'),
  timeout_seconds: z.number().optional().describe('Timeout in seconds, defaults to 120'),
});

export class ParseDiagnosticsTool extends CoreTool<typeof parseDiagnosticsSchema> {
  name = 'parse_diagnostics';
  description =
    'Run typecheck or lint and return a structured, readable list of errors and warnings.';
  schema = parseDiagnosticsSchema;

  async _call({
    source = 'auto',
    timeout_seconds = 120,
  }: z.infer<typeof parseDiagnosticsSchema>): Promise<string> {
    const root = this.workspace.root;
    let command: string | null = null;
    let mode: 'tsc' | 'eslint' = 'tsc';

    if (source === 'lint') {
      command = defaultLintCommand(root);
      mode = 'eslint';
    } else if (source === 'typecheck') {
      command = defaultTypecheckCommand(root);
    } else {
      command = defaultTypecheckCommand(root);
      if (!command) {
        command = defaultLintCommand(root);
        mode = 'eslint';
      }
    }

    if (!command) {
      return '[ERROR] No typecheck or lint command detected for this project.';
    }

    if (mode === 'eslint' && !command.includes('--format')) {
      command = `${command} --format json`;
    }

    const [approved, message] = await requestApproval('shell', command);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Diagnostics run was denied.'}`;
    }

    const result = await executeToolCommand(command, this.workspace, timeout_seconds);
    const combined = `${result.stdout}\n${result.stderr}`;
    const entries = mode === 'eslint'
      ? parseEslintJson(result.stdout) 
      : parseTscOutput(combined);

    const formatted = formatDiagnostics(entries);
    const status = result.exitCode === 0 ? '[OK]' : '[FAIL]';
    return `${status} Diagnostics (${mode})\nCommand: ${command}\nExit: ${result.exitCode}\n\n${formatted}`;
  }
}