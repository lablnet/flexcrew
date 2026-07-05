import * as fs from 'node:fs';
import type { AgentConfig } from '../../types/core.js';
import type { Workspace } from '../../workspace/Workspace.js';
import { evaluateCommandPolicy } from '../../execution/commandPolicy.js';
import { resolveExecutionTier } from '../../execution/executionRouter.js';
import { mentionsProtectedSkillPath } from '../skills/SkillProtection.js';
import { AppControlError } from './errors.js';

/**
 * Whether this agent may launch this command at all, checked before the user is asked. Returns the
 * absolute working directory.
 *
 * A windowed app can only run on the host, so modes whose commands are confined to the VM may not
 * start one; the folder must be inside the workspace; and the command passes the same policy as
 * `run_shell`.
 */
export function assertLaunchAllowed(input: {
  workspace: Workspace;
  config: AgentConfig;
  cwd?: string;
  /** The command (or executable and arguments) as one string, for the policy checks. */
  commandText: string;
}): string {
  const { workspace, config } = input;
  if (resolveExecutionTier(config) !== 'host') {
    throw new AppControlError(
      'Launching apps runs on this computer, which this mode does not allow. Ask the user to start the app with a debugging port (--remote-debugging-port) and use action "attach".'
    );
  }
  const cwd = workspace.resolve(input.cwd ?? '.');
  if (!workspace.isInScope(cwd) || workspace.isIgnored(cwd)) {
    throw new AppControlError('cwd must be a folder inside the workspace.');
  }
  if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    throw new AppControlError(`cwd is not a folder: ${input.cwd}`);
  }
  if (mentionsProtectedSkillPath(input.commandText, workspace.root)) {
    throw new AppControlError('app_control cannot access private skill packages.');
  }
  const policyError = evaluateCommandPolicy(input.commandText, { agentMode: config.agentMode, role: config.role });
  if (policyError) throw new AppControlError(policyError);
  return cwd;
}
