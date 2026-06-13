import { EventEmitter } from 'node:events';
import * as net from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendGuestCommand } from '../../../src/execution/hypermachine/GuestSocketClient.js';

vi.mock('node:net', () => ({ createConnection: vi.fn() }));

describe('guest command protocol', () => {
  let socket: EventEmitter & { write: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn>; setEncoding: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    socket = Object.assign(new EventEmitter(), { write: vi.fn(), destroy: vi.fn(), setEncoding: vi.fn() });
    vi.mocked(net.createConnection).mockReturnValue(socket as unknown as net.Socket);
  });
  afterEach(() => vi.useRealTimers());

  it('sends mount configuration as JSON and handles split response packets', async () => {
    const mounts = [{ tag: 'workspace', guestPath: '/workspace', readOnly: false }];
    const result = sendGuestCommand('/vm.sock', { cmd: 'python3 script.py', cwd: '/workspace', mounts, timeoutSec: 5 });
    socket.emit('connect');
    expect(JSON.parse(socket.write.mock.calls[0][0])).toMatchObject({ mounts, cwd: '/workspace', timeoutSec: 5 });
    socket.emit('data', '{"stdout":"Hello');
    socket.emit('data', ' guest","exit');
    socket.emit('data', 'Code":0}\n');
    expect(await result).toMatchObject({ exitCode: 0, stdout: 'Hello guest' });
    expect(socket.destroy).toHaveBeenCalledOnce();
  });

  it('collects streaming frames and accepts a final JSON frame on EOF', async () => {
    const result = sendGuestCommand('/vm.sock', { cmd: 'test' });
    socket.emit('data', '{"stdout":"first"}\n{"stderr":"warning"}\n{"stdout":"second","exitCode":0}');
    socket.emit('end');
    expect(await result).toMatchObject({ exitCode: 0, stdout: 'firstsecond', stderr: 'warning' });
  });

  it('returns a timeout instead of waiting forever for a guest', async () => {
    vi.useFakeTimers();
    const result = sendGuestCommand('/vm.sock', { cmd: 'test', timeoutSec: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toMatchObject({ exitCode: 124, stderr: expect.stringContaining('timed out') });
    expect(socket.destroy).toHaveBeenCalledOnce();
  });

  it('rejects malformed responses and missing exit status', async () => {
    let result = sendGuestCommand('/vm.sock', { cmd: 'test' });
    socket.emit('data', 'not-json\n');
    expect(await result).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('Invalid') });
    socket.removeAllListeners();
    result = sendGuestCommand('/vm.sock', { cmd: 'test' });
    socket.emit('end');
    expect(await result).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('without an exit status') });
  });
});
