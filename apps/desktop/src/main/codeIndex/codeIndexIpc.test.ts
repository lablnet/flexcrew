import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';

const { manageMock, searchMock, watchMock } = vi.hoisted(() => ({
  manageMock: vi.fn(),
  searchMock: vi.fn(),
  watchMock: vi.fn(),
}));

vi.mock('../agentHost.js', () => ({
  manageOpenCodeIndex: manageMock,
  searchOpenCodeIndex: searchMock,
  watchOpenCodeIndex: watchMock,
}));

import { CODE_INDEX_STATUS_CHANNEL, registerCodeIndexIpcHandlers } from './codeIndexIpc.js';

function fakeSender(id: number) {
  const emitter = new EventEmitter();
  let destroyed = false;
  const sent: Array<{ channel: string; payload: unknown }> = [];
  return {
    id,
    sent,
    emitter,
    isDestroyed: () => destroyed,
    send: (channel: string, payload: unknown) => { sent.push({ channel, payload }); },
    once: (event: string, listener: (...args: unknown[]) => void) => emitter.once(event, listener),
    removeListener: (event: string, listener: (...args: unknown[]) => void) => emitter.removeListener(event, listener),
    destroy: () => { destroyed = true; emitter.emit('destroyed'); },
  };
}

const sampleStatus = (state: CodeIndexStatus['state'] = 'ready'): CodeIndexStatus => ({
  root: '/tmp/project', enabled: true, state, files: 1, symbols: 2, processed: 1, total: 1, skipped: 0, failed: 0, problems: [], languages: [],
});

describe('registerCodeIndexIpcHandlers', () => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();

  beforeEach(() => {
    handlers.clear();
    manageMock.mockReset();
    searchMock.mockReset();
    watchMock.mockReset();
    registerCodeIndexIpcHandlers((channel, handler) => { handlers.set(channel, handler as (event: unknown, ...args: unknown[]) => unknown); });
  });

  it('pushes status updates to the watching window and cleans up destroyed listeners without leaking', async () => {
    const unsub1 = vi.fn();
    const unsub2 = vi.fn();
    let push1: ((status: CodeIndexStatus) => void) | undefined;
    watchMock
      .mockImplementationOnce(async (_session: string, onStatus: (s: CodeIndexStatus) => void) => {
        push1 = onStatus;
        return { status: sampleStatus('indexing'), unsubscribe: unsub1 };
      })
      .mockImplementationOnce(async () => ({ status: sampleStatus('ready'), unsubscribe: unsub2 }));

    const sender = fakeSender(1);
    const watch = handlers.get('code-index:watch')!;
    const unwatch = handlers.get('code-index:unwatch')!;

    await watch({ sender }, 'chat-1');
    expect(sender.emitter.listenerCount('destroyed')).toBe(1);
    push1?.(sampleStatus('ready'));
    expect(sender.sent).toEqual([{ channel: CODE_INDEX_STATUS_CHANNEL, payload: { sessionName: 'chat-1', status: sampleStatus('ready') } }]);

    // Re-watching detaches the previous destroyed listener and unsubscribes the old watch.
    await watch({ sender }, 'chat-2');
    expect(unsub1).toHaveBeenCalledTimes(1);
    expect(sender.emitter.listenerCount('destroyed')).toBe(1);

    // Unwatching detaches the destroyed listener and unsubscribes.
    unwatch({ sender });
    expect(unsub2).toHaveBeenCalledTimes(1);
    expect(sender.emitter.listenerCount('destroyed')).toBe(0);
  });

  it('unsubscribes immediately if the window is destroyed while watchOpenCodeIndex is pending', async () => {
    const unsub = vi.fn();
    let resolveWatch!: (value: { status: CodeIndexStatus; unsubscribe: () => void }) => void;
    watchMock.mockImplementationOnce(() => new Promise(resolve => { resolveWatch = resolve; }));

    const sender = fakeSender(2);
    const watch = handlers.get('code-index:watch')!;
    const pending = watch({ sender }, 'chat-1');

    sender.destroy();
    resolveWatch({ status: sampleStatus(), unsubscribe: unsub });
    await pending;

    expect(unsub).toHaveBeenCalledTimes(1);
    expect(sender.emitter.listenerCount('destroyed')).toBe(0);
  });

  it('unsubscribes when the window is destroyed after watch starts', async () => {
    const unsub = vi.fn();
    watchMock.mockResolvedValueOnce({ status: sampleStatus(), unsubscribe: unsub });

    const sender = fakeSender(3);
    const watch = handlers.get('code-index:watch')!;
    await watch({ sender }, 'chat-1');
    sender.destroy();

    expect(unsub).toHaveBeenCalledTimes(1);
  });
});
