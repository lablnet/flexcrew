import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import type { VmExecOptions, VmExecResult } from '../../types/hypermachine.js';

/** Ceiling for unparsed bytes plus accumulated output; the guest itself caps command output at 4 MiB before JSON escaping. */
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;
/** The guest enforces `timeoutSec` itself; the host only backstops it so a clean exit code 124 is normally received. */
const TIMEOUT_GRACE_MS = 5000;
/** How long a guest may take to acknowledge an in-band cancel before the channel is considered lost. */
const CANCEL_GRACE_MS = 5000;

interface PendingRequest {
  id: number;
  options: VmExecOptions;
  started: number;
  stdout: string;
  stderr: string;
  /** Bytes of stdout/stderr received so far, tracked incrementally to keep receive() linear. */
  outputBytes: number;
  resolve: (result: VmExecResult) => void;
  timer: ReturnType<typeof setTimeout>;
  abort: () => void;
  /** Set once a cancel frame was sent; the guest's final frame is then reported with this outcome. */
  cancelling?: { exitCode: number; message: string };
}

/** Private inherited stdio channel: QEMU virtio-serial or the dedicated WSL guest agent. */
export class GuestProcessTransport {
  private pending?: PendingRequest;
  private buffer = '';
  private bufferBytes = 0;
  private closed = false;
  private errors = '';
  private dispatching = false;
  private nextId = 1;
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

  /** Only commands run inside a guest-side stream loop that understands an in-band cancel frame. */
  private static supportsCancel(options: VmExecOptions): boolean { return (options.op ?? 'exec') === 'exec'; }

  private requestOnce(options: VmExecOptions): Promise<VmExecResult> {
    if (this.closed) return Promise.reject(new Error(`Native guest transport is closed. ${this.errors}`));
    if (this.pending) return Promise.reject(new Error('Native guest transport is busy.'));
    const started = Date.now();
    const id = this.nextId++;
    const cancellable = GuestProcessTransport.supportsCancel(options);
    return new Promise(resolve => {
      const abort = () => {
        const pending = this.pending;
        if (pending?.id === id) this.cancel(pending, 130, 'Native guest command cancelled.');
      };
      const timeoutMs = Math.max(1, (options.timeoutSec ?? 30) * 1000) + (cancellable ? TIMEOUT_GRACE_MS : 0);
      const timer = setTimeout(() => {
        const pending = this.pending;
        if (pending?.id === id) this.cancel(pending, 124, `Native guest command timed out. ${this.errors}`);
      }, timeoutMs);
      this.pending = { id, options, started, stdout: '', stderr: '', outputBytes: 0, resolve, timer, abort };
      if (options.signal?.aborted) { abort(); return; }
      options.signal?.addEventListener('abort', abort, { once: true });
      const { signal: _signal, ...request } = options;
      this.child.stdin.write(JSON.stringify({ ...request, id, cwd: options.cwd ?? '/tmp', env: options.env ?? {} }) + '\n');
    });
  }

  /**
   * Stop a running command without sacrificing the VM: ask the guest to cancel and wait for its final
   * frame. Request ids make any late frame from the cancelled command unmistakable, so the channel
   * stays reusable. Only a guest that does not answer in time (or an op without a cancel path) is
   * treated as a lost channel.
   */
  private cancel(pending: PendingRequest, exitCode: number, message: string): void {
    if (pending.cancelling) return;
    if (!GuestProcessTransport.supportsCancel(pending.options)) {
      this.finish(exitCode, message);
      this.fail(message);
      return;
    }
    pending.cancelling = { exitCode, message };
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => {
      if (this.pending !== pending) return;
      this.finish(exitCode, message);
      this.fail(message);
    }, CANCEL_GRACE_MS);
    try { this.child.stdin.write(JSON.stringify({ op: 'cancel', id: pending.id }) + '\n'); }
    catch { this.finish(exitCode, message); this.fail(message); }
  }

  private receive(data: string): void {
    if (this.closed) return;
    this.buffer += data;
    this.bufferBytes += Buffer.byteLength(data);
    if (this.bufferBytes + (this.pending?.outputBytes ?? 0) > MAX_RESPONSE_BYTES) {
      this.fail('Native guest response exceeds 20 MiB.'); return;
    }
    let newline: number;
    while (!this.closed && (newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline); this.buffer = this.buffer.slice(newline + 1);
      this.bufferBytes -= Buffer.byteLength(line) + 1;
      if (!line.trim()) continue;
      try {
        const frame = JSON.parse(line);
        const pending = this.pending;
        // A frame tagged with another request's id belongs to a command that was already cancelled.
        if (typeof frame.id === 'number' && frame.id !== pending?.id) continue;
        if (!pending) throw new Error('Unexpected native guest frame.');
        if (typeof frame.stdout === 'string') { pending.stdout += frame.stdout; pending.outputBytes += Buffer.byteLength(frame.stdout); }
        if (typeof frame.stderr === 'string') { pending.stderr += frame.stderr; pending.outputBytes += Buffer.byteLength(frame.stderr); }
        if (Number.isInteger(frame.exitCode)) {
          const options = pending.options;
          if (frame.exitCode === 0 && (options.op === 'bootstrap' || options.op === 'health') &&
            (frame.protocolVersion !== 1 || frame.ready !== true || frame.network !== (options.network === true) || JSON.stringify(frame.mounts) !== JSON.stringify(options.mounts ?? []))) {
            throw new Error('Native guest readiness, network or mount verification failed.');
          }
          if (pending.cancelling) this.finish(pending.cancelling.exitCode, pending.cancelling.message);
          else this.finish(frame.exitCode);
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
