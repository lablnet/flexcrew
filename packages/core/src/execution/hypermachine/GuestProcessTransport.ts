import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import type { VmExecOptions, VmExecResult } from '../../types/hypermachine.js';

/** Private inherited stdio channel: QEMU virtio-serial or the dedicated WSL guest agent. */
export class GuestProcessTransport {
  private pending?: {
    options: VmExecOptions; started: number; stdout: string; stderr: string;
    resolve: (result: VmExecResult) => void; timer: ReturnType<typeof setTimeout>; abort: () => void;
  };
  private buffer = '';
  private closed = false;
  private errors = '';
  private dispatching = false;
  private readonly queued: Array<() => void> = [];

  constructor(private readonly child: ChildProcessWithoutNullStreams, private readonly onFailure: (message: string) => void) {
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data: string) => this.receive(data));
    child.stderr.on('data', data => { this.errors = (this.errors + data.toString()).slice(-8192); });
    child.on('error', error => this.fail(error.message));
    child.on('exit', (code, signal) => this.fail(`Native guest process exited (${signal ?? code}). ${this.errors}`));
    child.stdin.on('error', error => this.fail(error.message));
  }

  get busy(): boolean { return this.dispatching; }
  get connected(): boolean { return !this.closed && this.child.exitCode === null && this.child.signalCode === null; }

  /** Health probes and commands share one channel; queue them instead of rejecting a valid command. */
  request(options: VmExecOptions): Promise<VmExecResult> {
    return new Promise((resolve, reject) => {
      const dispatch = () => {
        const response = options.signal?.aborted
          ? Promise.resolve({ exitCode: 130, stdout: '', stderr: 'Native guest command cancelled.', durationMs: 0 })
          : this.requestOnce(options);
        void response.then(resolve, reject).then(() => {
          const next = this.queued.shift();
          if (next) next(); else this.dispatching = false;
        });
      };
      if (this.dispatching) this.queued.push(dispatch);
      else { this.dispatching = true; dispatch(); }
    });
  }

  private requestOnce(options: VmExecOptions): Promise<VmExecResult> {
    if (this.closed) return Promise.reject(new Error(`Native guest transport is closed. ${this.errors}`));
    if (this.pending) return Promise.reject(new Error('Native guest transport is busy.'));
    const started = Date.now();
    return new Promise(resolve => {
      const abort = () => {
        this.finish(130, 'Native guest command cancelled.');
        // Never reuse a stream after cancellation/timeout: a late final frame could impersonate the next command.
        this.fail('Native guest command cancelled.');
      };
      const timer = setTimeout(() => {
        this.finish(124, `Native guest command timed out. ${this.errors}`);
        this.fail('Native guest command timed out.');
      }, Math.max(1, (options.timeoutSec ?? 30) * 1000));
      this.pending = { options, started, stdout: '', stderr: '', resolve, timer, abort };
      if (options.signal?.aborted) { abort(); return; }
      options.signal?.addEventListener('abort', abort, { once: true });
      const { signal: _signal, ...request } = options;
      this.child.stdin.write(JSON.stringify({ ...request, cwd: options.cwd ?? '/tmp', env: options.env ?? {} }) + '\n');
    });
  }

  private receive(data: string): void {
    if (this.closed) return;
    this.buffer += data;
    if (Buffer.byteLength(this.buffer) + Buffer.byteLength(this.pending?.stdout ?? '') + Buffer.byteLength(this.pending?.stderr ?? '') > 20 * 1024 * 1024) {
      this.fail('Native guest response exceeds 20 MiB.'); return;
    }
    let newline: number;
    while (!this.closed && (newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline); this.buffer = this.buffer.slice(newline + 1);
      if (!line.trim()) continue;
      try {
        const frame = JSON.parse(line);
        const pending = this.pending;
        if (!pending) throw new Error('Unexpected native guest frame.');
        if (typeof frame.stdout === 'string') pending.stdout += frame.stdout;
        if (typeof frame.stderr === 'string') pending.stderr += frame.stderr;
        if (Number.isInteger(frame.exitCode)) {
          const options = pending.options;
          if (frame.exitCode === 0 && (options.op === 'bootstrap' || options.op === 'health') &&
            (frame.protocolVersion !== 1 || frame.ready !== true || frame.network !== (options.network === true) || JSON.stringify(frame.mounts) !== JSON.stringify(options.mounts ?? []))) {
            throw new Error('Native guest readiness, network or mount verification failed.');
          }
          this.finish(frame.exitCode);
        }
      } catch (error) { this.fail(error instanceof Error ? error.message : String(error)); }
    }
  }

  private finish(exitCode: number, error = ''): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = undefined;
    clearTimeout(pending.timer);
    pending.options.signal?.removeEventListener('abort', pending.abort);
    pending.resolve({ exitCode, stdout: pending.stdout, stderr: pending.stderr + error, durationMs: Date.now() - pending.started });
  }

  close(): void { this.closed = true; this.finish(130, 'Native guest stopped.'); }
  private fail(message: string): void {
    if (this.closed) return;
    this.closed = true;
    this.finish(1, message);
    this.onFailure(message);
  }
}
