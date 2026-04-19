/**
 * Shared types for multi-tier shell command execution.
 */

/**
 * Result of a command run including stdout, stderr, and execution tier.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  tier: string;
}

/**
 * Options passed to tier-specific command executors.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CommandRunOptions {
  cwd: string;
  timeout: number;
  tier: string;
}