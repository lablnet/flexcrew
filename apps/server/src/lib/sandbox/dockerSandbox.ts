import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Sandbox, SandboxRequest, SandboxResult } from '../../core/ports/sandbox.js';

export interface DockerSandboxOptions {
  image: string;
  memory: string;
  cpus: string;
  defaultTimeoutMs: number;
  /**
   * Where per-command working directories are created. When the runner itself runs in a container that talks to the
   * host's Docker daemon, this must be a directory mounted at the *same path* in both places, because the daemon
   * resolves bind-mount paths on the host.
   */
  workRoot?: string;
  /**
   * Ceiling for everything a command may leave in its working directory. The bind mount has no filesystem quota,
   * so this is enforced by a ulimit (single files) and a watcher that kills the container (many files).
   */
  maxTotalBytes?: number;
}

/** Cap per stream so a runaway command cannot exhaust server memory. */
const MAX_OUTPUT_BYTES = 64 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const WATCH_INTERVAL_MS = 400;

/**
 * Runs each command in a throwaway container with no network, no capabilities, a read-only root
 * filesystem and hard CPU/memory/process limits. Only a private copy of the workspace is mounted.
 * The API process holds no secrets the container can reach, and the container holds none of ours.
 */
export class DockerSandbox implements Sandbox {
  readonly enabled = true;

  constructor(private readonly options: DockerSandboxOptions) {}

  async run(request: SandboxRequest): Promise<SandboxResult> {
    const directory = await mkdtemp(join(this.options.workRoot ?? tmpdir(), 'fc-sbx-'));
    try {
      // The sandbox user is unprivileged and must be able to write here.
      await chmod(directory, 0o777);
      for (const [path, data] of request.files) await place(directory, path, data);
      const result = await this.execute(directory, request.command, request.timeoutMs ?? this.options.defaultTimeoutMs);
      return { ...result, files: await collect(directory, request.maxFileBytes) };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private execute(directory: string, command: string, timeoutMs: number): Promise<Omit<SandboxResult, 'files'>> {
    const name = `fc-sbx-${randomUUID()}`;
    const maxTotal = this.options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
    const args = [
      'run', '--rm', '-q', '--name', name,
      '--network', 'none',
      '--memory', this.options.memory, '--memory-swap', this.options.memory,
      '--cpus', this.options.cpus,
      '--pids-limit', '128',
      '--ulimit', `fsize=${maxTotal}:${maxTotal}`,
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      '--read-only', '--tmpfs', '/tmp:rw,size=64m,noexec',
      '--user', '65534:65534',
      '-v', `${directory}:/work:rw`, '-w', '/work',
      '-e', 'HOME=/tmp',
      this.options.image,
      'sh', '-c', command,
    ];

    return new Promise((resolve) => {
      const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout: Buffer = Buffer.alloc(0);
      let stderr: Buffer = Buffer.alloc(0);
      let truncated = false;
      let timedOut = false;
      let overQuota = false;

      const collectChunk = (current: Buffer, chunk: Buffer): Buffer => {
        if (current.length >= MAX_OUTPUT_BYTES) { truncated = true; return current; }
        const room = MAX_OUTPUT_BYTES - current.length;
        if (chunk.length > room) truncated = true;
        return Buffer.concat([current, chunk.subarray(0, room)]);
      };
      child.stdout.on('data', (chunk: Buffer) => { stdout = collectChunk(stdout, chunk); });
      child.stderr.on('data', (chunk: Buffer) => { stderr = collectChunk(stderr, chunk); });

      // Killing the docker CLI would leave the container running; kill the container itself.
      const kill = (): void => { spawn('docker', ['kill', name], { stdio: 'ignore' }).on('error', () => {}); };
      const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
      // Walking a big tree costs real I/O, so each pass is followed by a pause of at least four times its own duration:
      // the watcher never uses more than about a fifth of the disk time, however many files the command creates.
      let watching = true;
      const watch = async (): Promise<void> => {
        const started = Date.now();
        try {
          if (await directoryBytes(directory, maxTotal) > maxTotal) { overQuota = true; kill(); return; }
        } catch { /* the directory may vanish as the container exits */ }
        if (watching) watcher = setTimeout(() => { void watch(); }, Math.max(WATCH_INTERVAL_MS, (Date.now() - started) * 4));
      };
      let watcher = setTimeout(() => { void watch(); }, WATCH_INTERVAL_MS);
      const stopWatching = (): void => { watching = false; clearTimeout(watcher); };

      child.on('error', (error) => {
        clearTimeout(timer);
        stopWatching();
        resolve({ exitCode: null, stdout: '', stderr: `Sandbox unavailable: ${error.message}`, timedOut: false, truncated: false });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        stopWatching();
        const note = overQuota ? `\n[stopped: the command wrote more than ${Math.round(maxTotal / (1024 * 1024))} MB]` : '';
        resolve({ exitCode: timedOut || overQuota ? null : code, stdout: stdout.toString('utf8'), stderr: stderr.toString('utf8') + note, timedOut, truncated });
      });
    });
  }
}

/** Used when sandboxing is switched off: every call explains why nothing ran. */
export class DisabledSandbox implements Sandbox {
  readonly enabled = false;

  async run(): Promise<SandboxResult> {
    return { exitCode: null, stdout: '', stderr: 'Command execution is not enabled on this server.', timedOut: false, truncated: false, files: new Map() };
  }
}

async function place(root: string, path: string, data: Buffer): Promise<void> {
  const normalized = path.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0') || normalized.split('/').some((seg) => seg === '..' || seg === '.')) {
    throw new Error(`Invalid sandbox file path: ${path}`);
  }
  const target = join(root, normalized);
  await mkdir(dirname(target), { recursive: true, mode: 0o777 });
  // mkdir's mode is masked by umask; widen every directory we created so the sandbox user can write in it.
  let current = dirname(target);
  while (current.length > root.length) { await chmod(current, 0o777); current = dirname(current); }
  await writeFile(target, data, { mode: 0o666 });
  await chmod(target, 0o666);
}

/** Regular files only. Symlinks and special files created by a command are ignored so they cannot point outside the workspace. */
async function collect(root: string, maxFileBytes: number): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(dir)) {
      const full = join(dir, entry);
      const info = await lstat(full);
      const relative = prefix ? `${prefix}/${entry}` : entry;
      if (info.isDirectory()) await walk(full, relative);
      else if (info.isFile() && info.size <= maxFileBytes) files.set(relative, await readFile(full));
    }
  };
  await walk(root, '');
  return files;
}

/** Total size of regular files under a directory (symlinks are not followed). Stops early once `stopAfter` is exceeded. */
async function directoryBytes(root: string, stopAfter = Infinity): Promise<number> {
  let total = 0;
  for (const entry of await readdir(root)) {
    const full = join(root, entry);
    const info = await lstat(full).catch(() => null);
    if (!info) continue;
    if (info.isDirectory()) total += await directoryBytes(full, stopAfter - total).catch(() => 0);
    else if (info.isFile()) total += info.size;
    if (total > stopAfter) return total;
  }
  return total;
}
