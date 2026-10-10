/**
 * Result of a tiered shell command run including stdout, stderr, and execution tier.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  tier: string;
  /** Set when the command was still running at its time limit and now continues as this background task; `stdout`/`stderr` hold its output so far and `exitCode` means nothing yet. */
  backgroundTaskId?: string;
}

/** A host command that reached its time limit while still running. */
export interface RunningCommand {
  child: import('node:child_process').ChildProcess;
  /** Output collected so far. */
  stdout: string;
  stderr: string;
}

/**
 * Options passed to tier-specific command executors.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CommandRunOptions {
  /** True only after a human approves internet for this operation. */
  network?: boolean;
  cwd: string;
  timeout: number;
  tier: string;
  /**
   * Host tier only. Called when the command is still running at its time limit. Returning a result
   * takes the process over (the executor stops watching it and resolves with that result);
   * returning null stops the command, as without this option.
   */
  atTimeLimit?: (running: RunningCommand) => CommandResult | null;
}

/**
 * Detected native VM backend for the current host platform.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export type NativeVmBackend =
  | 'hypermachine'
  | 'native-mac'
  | 'native-win'
  | 'native-linux'
  | 'lima'
  | 'wsl2'
  | 'docker'
  | 'none';

/**
 * Agent context used when evaluating command policy.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface PolicyContext {
  agentMode?: string;
  role?: string;
}