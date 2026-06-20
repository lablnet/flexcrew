import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestProcessTransport } from '../../../src/execution/hypermachine/GuestProcessTransport.js';

function fixture() {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null, signalCode: null });
  const failed = vi.fn();
  const transport = new GuestProcessTransport(child as unknown as ChildProcessWithoutNullStreams, failed);
  return { child, failed, transport };
}
afterEach(() => vi.useRealTimers());
describe('private guest process transport', () => {
  it('handles split streamed frames and sequential requests without leaking previous output', async () => {
    const { child, transport } = fixture();
    const first = transport.request({ cmd: 'one' });
    expect(JSON.parse(child.stdin.read().toString())).toMatchObject({ cmd: 'one', cwd: '/tmp' });
    child.stdout.write('{"stdout":"fi'); child.stdout.write('rst"}\n{"exitCode":0}\n');
    expect(await first).toMatchObject({ exitCode: 0, stdout: 'first' });
    const second = transport.request({ cmd: 'two' });
    await vi.waitFor(() => expect(child.stdin.readableLength).toBeGreaterThan(0));
    child.stdout.write('{"stdout":"second","exitCode":0}\n');
    expect(await second).toMatchObject({ exitCode: 0, stdout: 'second' });
  });

  it.each(['mounts', 'network', 'protocolVersion'])('rejects incorrect %s evidence at bootstrap', async key => {
    const { child, transport, failed } = fixture();
    const mounts = [{ tag: 'skill', guestPath: '/skill', readOnly: true }];
    const pending = transport.request({ op: 'bootstrap', cmd: '', mounts, network: false });
    child.stdout.write(JSON.stringify({ exitCode: 0, ready: true, mounts, network: false, protocolVersion: 1, [key]: null }) + '\n');
    expect(await pending).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('verification failed') });
    expect(failed).toHaveBeenCalledOnce();
  });

  it('cancels in-band, keeps the VM channel usable and ignores late frames from the cancelled command', async () => {
    const { child, transport, failed } = fixture(); const controller = new AbortController();
    const pending = transport.request({ cmd: 'wait', signal: controller.signal });
    const { id } = JSON.parse(child.stdin.read().toString());
    controller.abort();
    expect(JSON.parse(child.stdin.read().toString())).toEqual({ op: 'cancel', id });
    child.stdout.write(JSON.stringify({ id, exitCode: 130, stderr: 'Guest command cancelled.' }) + '\n');
    expect(await pending).toMatchObject({ exitCode: 130 });
    // A straggler tagged with the old id must not complete the next command.
    const next = transport.request({ cmd: 'next' });
    await vi.waitFor(() => expect(child.stdin.readableLength).toBeGreaterThan(0));
    const nextId = JSON.parse(child.stdin.read().toString()).id;
    expect(nextId).not.toBe(id);
    child.stdout.write(JSON.stringify({ id, exitCode: 0, stdout: 'late' }) + '\n');
    child.stdout.write(JSON.stringify({ id: nextId, exitCode: 0, stdout: 'ok' }) + '\n');
    expect(await next).toMatchObject({ exitCode: 0, stdout: 'ok' });
    expect(failed).not.toHaveBeenCalled();
  });

  it('treats an unresponsive guest as a lost channel after the cancel grace period', async () => {
    vi.useFakeTimers();
    const { child, transport, failed } = fixture(); const controller = new AbortController();
    const pending = transport.request({ cmd: 'wait', signal: controller.signal });
    controller.abort();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await pending).toMatchObject({ exitCode: 130 });
    expect(failed).toHaveBeenCalledOnce();
    child.stdin.destroy();
  });

  it('bounds silent guests and reports unexpected process exits with diagnostics', async () => {
    vi.useFakeTimers();
    const { child, transport } = fixture();
    const pending = transport.request({ cmd: 'wait', timeoutSec: 1 });
    // Host backstop: guest timeout + grace, then the cancel grace period.
    await vi.advanceTimersByTimeAsync(1000 + 5000 + 5000);
    expect(await pending).toMatchObject({ exitCode: 124 });
    const other = fixture(); const running = other.transport.request({ cmd: 'run' });
    other.child.stderr.write('KVM failure'); other.child.emit('exit', 1, null);
    expect(await running).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('KVM failure') });
    child.stdin.destroy();
  });
});
