export interface SandboxRequest {
  /** Workspace files to place in the working directory, keyed by relative path. */
  files: ReadonlyMap<string, Buffer>;
  command: string;
  timeoutMs?: number;
  /** Files larger than this are not returned (they cannot be saved back anyway). */
  maxFileBytes: number;
}

export interface SandboxResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** True when output was cut at the size cap. */
  truncated: boolean;
  /** Regular files in the working directory after the command ran (symlinks and special files are dropped). */
  files: Map<string, Buffer>;
}

/**
 * Runs untrusted shell commands in isolation. The API process never executes them itself: implementations
 * must have no access to the server's secrets and no network by default. Taking and returning file sets
 * (rather than a host directory) lets the sandbox live on another machine.
 */
export interface Sandbox {
  readonly enabled: boolean;
  run(request: SandboxRequest): Promise<SandboxResult>;
}
