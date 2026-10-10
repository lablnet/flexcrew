/**
 * Routes shell commands to host, VM, or Docker based on agent config and policy.
 */
import { AgentConfig } from '../types/core.js';
import { ExecutionTier } from '../types/agent.js';
import { evaluateCommandPolicy } from './commandPolicy.js';
import { runInDocker, isDockerAvailable } from './dockerExecutor.js';
import { runOnHost } from './hostExecutor.js';
import { runInVm } from './vmExecutor.js';
import { runOnRemote } from './remoteExecutor.js';
import { CommandResult, CommandRunOptions } from '../types/execution.js';

/**
 * Resolve the execution tier for an agent (explicit override or mode default).
 *
 * @param config Agent configuration
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Execution tier (host, vm, or docker)
 */
export function resolveExecutionTier(config: AgentConfig): ExecutionTier {
  // A chat on another machine always runs its commands there, whatever else is set.
  if (config.remote) return 'ssh';
  if (config.executionTier) return config.executionTier;
  if (config.agentMode === 'cowork' || config.role === 'cowork') return 'vm';
  return 'host';
}

/**
 * Execute a shell command after policy check and tier routing.
 *
 * @param command Shell command string
 * @param cwd Working directory
 * @param config Agent configuration
 * @param timeout Timeout in seconds (default 30)
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Command result including tier and streams
 */
export async function executeCommand(
  command: string,
  cwd: string,
  config: AgentConfig,
  timeout = 30,
  network = false,
  atTimeLimit?: CommandRunOptions['atTimeLimit']
): Promise<CommandResult> {
  // Evaluate command policy
  const policyError = evaluateCommandPolicy(command, {
    agentMode: config.agentMode,
    role: config.role,
  });
  // Block command if policy error
  if (policyError) {
    return { exitCode: 1, stdout: '', stderr: `[POLICY BLOCKED] ${policyError}`, tier: 'blocked' };
  }

  // Resolve execution tier
  // Execution Tier means where the command will be executed.
  // host, vm, or docker
  const tier = resolveExecutionTier(config);
  const opts = { cwd, timeout, tier, network };

  switch (tier) {
    case 'vm':
      // Run command in VM
      return runInVm(command, opts);
    case 'ssh':
      return runOnRemote(command, opts, config.remote!.connection);
    case 'docker':
      // Run command in Docker
      if (!isDockerAvailable()) {
        return {
          exitCode: 1,
          stdout: '',
          stderr: '[DOCKER UNAVAILABLE] Docker is required for sandboxed execution.',
          tier: 'docker-unavailable',
        };
      }
      // Run command in docker
      return runInDocker(command, opts);
    case 'host':
    default:
      // Run command on host
      return runOnHost(command, { ...opts, atTimeLimit });
  }
}

/**
 * Format a command result for display in tool output.
 *
 * @param command Original command string
 * @param result Command execution result
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Formatted multi-line summary
 */
export function formatCommandResult(command: string, result: CommandResult): string {
  const header = `Command: ${command}\nTier: ${result.tier}\nExit: ${result.exitCode}\n`;
  let out = header + `STDOUT:\n${result.stdout.slice(0, 8000)}\n`;
  if (result.stderr) out += `STDERR:\n${result.stderr.slice(0, 4000)}`;
  return out;
}
