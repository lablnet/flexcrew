import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from 'electron';

const __dirname = dirname(fileURLToPath(import.meta.url));

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function resolveNativeHelperPath(): string {
  const exe = process.platform === 'win32' ? 'flexcrew-desktop-helper.exe' : 'flexcrew-desktop-helper';
  if (app.isPackaged) {
    return join(process.resourcesPath, 'native-bin', process.platform, exe);
  }
  return join(__dirname, '../../../../native/desktop-control/bin', process.platform, exe);
}

export class NativeHelperClient {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<number, PendingRpc>();
  private readonly takeoverListeners = new Set<() => void>();

  isBinaryPresent(): boolean {
    return existsSync(resolveNativeHelperPath());
  }

  onTakeoverDetected(listener: () => void): () => void {
    this.takeoverListeners.add(listener);
    return () => this.takeoverListeners.delete(listener);
  }

  private ensureStarted(): ChildProcessWithoutNullStreams {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc;
    }
    const binPath = resolveNativeHelperPath();
    if (!existsSync(binPath)) {
      throw new Error(
        `Desktop Control helper binary not found at ${binPath}. Run "pnpm --filter @flexcrew/desktop build:native-helper" first.`
      );
    }
    const proc = spawn(binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = proc;
    this.buffer = '';

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      let idx: number;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        this.handleLine(line);
      }
    });

    proc.on('exit', () => {
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('Desktop Control helper exited unexpectedly.'));
      }
      this.pending.clear();
      if (this.proc === proc) this.proc = null;
    });

    return proc;
  }

  private handleLine(line: string): void {
    let msg: { id?: number; method?: string; result?: unknown; error?: { message?: string } };
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.method === 'human_input_detected') {
      for (const listener of this.takeoverListeners) {
        try {
          listener();
        } catch {
          // ignore
        }
      }
      return;
    }
    if (typeof msg.id === 'number') {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.error) {
        pending.reject(new Error(msg.error.message || 'Native helper error'));
      } else {
        pending.resolve(msg.result);
      }
    }
  }

  async call<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 15000
  ): Promise<T> {
    const proc = this.ensureStarted();
    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        if (this.proc === proc && !proc.killed) {
          proc.kill();
        }
        reject(new Error(`Desktop Control helper timed out on "${method}".`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });

      proc.stdin.write(payload, (err) => {
        if (err) {
          const p = this.pending.get(id);
          if (p) {
            clearTimeout(p.timer);
            this.pending.delete(id);
            reject(err);
          }
        }
      });
    });
  }

  dispose(): void {
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
    }
    this.proc = null;
  }
}
