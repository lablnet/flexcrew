import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { Sandbox, SandboxRequest, SandboxResult } from '../../core/ports/sandbox.js';

export interface DockerSandboxOptions {
  image: string;
  memory: string;
  cpus: string;
  defaultTimeoutMs: number;
}

/** Cap per stream so a runaway command cannot exhaust server memory. */
const MAX_OUTPUT_BYTES = 64 * 1024;

/**
 * Runs each command in a throwaway container with no network, no capabilities, a read-only root
 * filesystem and hard CPU/memory/process limits. Only the workspace directory is mounted.
 * The API process holds no secrets the container can reach, and the container holds none of ours.
 */
export class DockerSandbox implements Sandbox {
  readonly enabled = true;

  constructor(private readonly options: DockerSandboxOptions) {}

  run(request: SandboxRequest): Promise<SandboxResult> {
    const name = `fc-sbx-${randomUUID()}`;
    const timeoutMs = request.timeoutMs ?? this.options.defaultTimeoutMs;
    const args = [
      'run', '--rm', '-q', '--name', name,
      '--network', 'none',
      '--memory', this.options.memory, '--memory-swap', this.options.memory,
      '--cpus', this.options.cpus,
      '--pids-limit', '128',
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--read-only', '--tmpfs', '/tmp:rw,size=64m,noexec',
      '--user', '65534:65534',
      '-v', `${request.directory}:/work:rw`, '-w', '/work',
      '-e', 'HOME=/tmp',
      this.options.image,
      'sh', '-c', request.command,
    ];

    return new Promise((resolve) => {
      const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout: Buffer = Buffer.alloc(0);
      let stderr: Buffer = Buffer.alloc(0);
      let truncated = false;
      let timedOut = false;

      const collect = (current: Buffer, chunk: Buffer): Buffer => {
        if (current.length >= MAX_OUTPUT_BYTES) { truncated = true; return current; }
        const room = MAX_OUTPUT_BYTES - current.length;
        if (chunk.length > room) truncated = true;
        return Buffer.concat([current, chunk.subarray(0, room)]);
      };
      child.stdout.on('data', (chunk: Buffer) => { stdout = collect(stdout, chunk); });
      child.stderr.on('data', (chunk: Buffer) => { stderr = collect(stderr, chunk); });

      const timer = setTimeout(() => {
        timedOut = true;
        // Killing the docker CLI would leave the container running; kill the container itself.
        spawn('docker', ['kill', name], { stdio: 'ignore' }).on('error', () => {});
      }, timeoutMs);

      child.on('error', (error) => {
        clearTimeout(timer);
        resolve({ exitCode: null, stdout: '', stderr: `Sandbox unavailable: ${error.message}`, timedOut: false, truncated: false });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ exitCode: timedOut ? null : code, stdout: stdout.toString('utf8'), stderr: stderr.toString('utf8'), timedOut, truncated });
      });
    });
  }
}

/** Used when sandboxing is switched off: every call explains why nothing ran. */
export class DisabledSandbox implements Sandbox {
  readonly enabled = false;

  async run(): Promise<SandboxResult> {
    return { exitCode: null, stdout: '', stderr: 'Command execution is not enabled on this server.', timedOut: false, truncated: false };
  }
}
