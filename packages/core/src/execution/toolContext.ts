/**
 * Shared helpers for tools that run shell commands through ExecutionRouter.
 */
import { getParentAgentContext } from '../agent/parentContext.js';
import { DEFAULT_AGENT_CONFIG } from '../agent/constants.js';
import { AgentConfig } from '../types/core.js';
import { CommandResult, CommandRunOptions } from '../types/execution.js';
import { Workspace } from '../workspace/Workspace.js';
import { executeCommand, formatCommandResult } from './executionRouter.js';

/**
 * Resolve agent config for a tool call (parent agent or workspace defaults).
 * 
 * @param workspace The workspace to resolve the agent config for
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Agent config
 */
export function resolveToolAgentConfig(workspace: Workspace): AgentConfig {
  const parent = getParentAgentContext();
  return (
    parent?.agent.config ?? {
      ...DEFAULT_AGENT_CONFIG,
      projectRoot: workspace.root,
    }
  );
}

/**
 * Run a command through policy + tier routing using the active agent config.
 * 
 * @param command The command to execute
 * @param workspace The workspace to execute the command in
 * @param timeoutSeconds The timeout in seconds
 * @param configOverride Optional config override
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result
 */
export async function executeToolCommand(
  command: string,
  workspace: Workspace,
  timeoutSeconds: number,
  configOverride?: Partial<AgentConfig>,
  network = false,
  atTimeLimit?: CommandRunOptions['atTimeLimit']
): Promise<CommandResult> {
  const config: AgentConfig = {
    ...resolveToolAgentConfig(workspace),
    ...configOverride,
  };
  return executeCommand(command, workspace.root, config, timeoutSeconds, network, atTimeLimit);
}

/**
 * Format a workflow tool result (tests, lint, typecheck, etc.) with a summary line.
 * 
 * @param summary A summary of the command result
 * @param command The command that was executed
 * @param result The result of the command
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Formatted command result
 */
export function formatWorkflowCommandResult(
  summary: string,
  command: string,
  result: CommandResult
): string {
  if (result.tier === 'blocked' || result.tier === 'vm-unavailable' || result.tier === 'docker-unavailable') {
    return result.stderr || formatCommandResult(command, result);
  }

  const status =
    result.exitCode === 0 ? '[OK]' : result.exitCode === 1 ? '[FAIL]' : '[TIMEOUT]';

  let out = `Command: ${command}\nExit: ${result.exitCode}\n${status} ${summary}\nTier: ${result.tier}\n`;
  if (result.stdout) {
    out += `STDOUT:\n${result.stdout.slice(0, 8000)}\n`;
  }
  if (result.stderr) {
    out += `STDERR:\n${result.stderr.slice(0, 4000)}`;
  }
  return out.trim();
}
