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

  it('invalidates the channel on cancellation so late frames cannot complete another command', async () => {
    const { child, transport, failed } = fixture(); const controller = new AbortController();
    const pending = transport.request({ cmd: 'wait', signal: controller.signal });
    controller.abort(); expect(await pending).toMatchObject({ exitCode: 130 });
    child.stdout.write('{"exitCode":0}\n');
    await expect(transport.request({ cmd: 'next' })).rejects.toThrow('closed');
    expect(failed).toHaveBeenCalledOnce();
  });

  it('bounds silent guests and reports unexpected process exits with diagnostics', async () => {
    vi.useFakeTimers();
    const { child, transport } = fixture();
    const pending = transport.request({ cmd: 'wait', timeoutSec: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toMatchObject({ exitCode: 124 });
    const other = fixture(); const running = other.transport.request({ cmd: 'run' });
    other.child.stderr.write('KVM failure'); other.child.emit('exit', 1, null);
    expect(await running).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('KVM failure') });
    child.stdin.destroy();
  });
});
