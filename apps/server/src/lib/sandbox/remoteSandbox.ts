import { ApiError } from '../../core/errors/ApiError.js';
import type { Sandbox, SandboxRequest, SandboxResult } from '../../core/ports/sandbox.js';

export interface RemoteSandboxOptions {
  url: string;
  token: string;
  defaultTimeoutMs: number;
}

interface WireFile { path: string; data: string }
interface WireResult { exitCode: number | null; stdout: string; stderr: string; timedOut: boolean; truncated: boolean; files: WireFile[] }

/**
 * Talks to a separate sandbox runner service (see `runner/`). The runner is the only component that needs
 * access to a container engine, so the API itself stays unprivileged and can run on plain container hosting.
 */
export class RemoteSandbox implements Sandbox {
  readonly enabled = true;

  constructor(private readonly options: RemoteSandboxOptions) {}

  async run(request: SandboxRequest): Promise<SandboxResult> {
    const timeoutMs = request.timeoutMs ?? this.options.defaultTimeoutMs;
    let response: Response;
    try {
      response = await fetch(`${this.options.url.replace(/\/$/, '')}/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.token}` },
        body: JSON.stringify({
          command: request.command, timeoutMs, maxFileBytes: request.maxFileBytes,
          files: [...request.files].map(([path, data]) => ({ path, data: data.toString('base64') })),
        }),
        // The command's own limit plus time to copy files both ways.
        signal: AbortSignal.timeout(timeoutMs + 30_000),
      });
    } catch {
      throw new ApiError('The command runner is unavailable right now', 503, 'sandbox_unavailable');
    }
    if (response.status === 503 || response.status === 429) throw new ApiError('The command runner is busy. Try again shortly.', 503, 'sandbox_busy');
    if (!response.ok) throw new ApiError('The command runner rejected the request', 502, 'sandbox_error');

    const result = (await response.json()) as WireResult;
    return { ...result, files: new Map(result.files.map((file) => [file.path, Buffer.from(file.data, 'base64')])) };
  }
}
