export interface SandboxRequest {
  /** Host directory mounted read-write as the command's working directory. */
  directory: string;
  command: string;
  timeoutMs?: number;
}

export interface SandboxResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** True when output was cut at the size cap. */
  truncated: boolean;
}

/**
 * Runs untrusted shell commands in isolation. The API process never executes them itself:
 * implementations must have no access to the server's secrets or network by default.
 */
export interface Sandbox {
  readonly enabled: boolean;
  run(request: SandboxRequest): Promise<SandboxResult>;
}
