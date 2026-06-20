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