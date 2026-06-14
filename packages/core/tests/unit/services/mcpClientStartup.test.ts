import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ connect: vi.fn(), listTools: vi.fn(), close: vi.fn(), transportClose: vi.fn() }));
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({ Client: class {
  connect = mocks.connect;
  listTools = mocks.listTools;
  close = mocks.close;
} }));
vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => ({ StdioClientTransport: class { close = mocks.transportClose; } }));
import { McpConnection } from '../../../src/services/mcp/client.js';

describe('bounded MCP startup', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.resetAllMocks();
    mocks.connect.mockResolvedValue(undefined);
    mocks.listTools.mockResolvedValue({ tools: [{ name: 'test-tool' }] });
    mocks.close.mockResolvedValue(undefined); mocks.transportClose.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());
  const connection = () => new McpConnection('fixture', { command: 'fixture-command', args: [] });

  it('connects healthy servers and shares duplicate connection attempts', async () => {
    const server = connection();
    await Promise.all([server.connect(), server.connect()]);
    expect(mocks.connect).toHaveBeenCalledOnce();
    expect(server.isConnected).toBe(true);
    expect(server.getTools()).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    await server.disconnect();
    expect(server.isConnected).toBe(false);
  });

  it('times out stalled transport startup and closes it instead of hanging the app', async () => {
    mocks.connect.mockImplementation(() => new Promise(() => {}));
    const server = connection();
    const result = server.connect().catch(error => error as Error);
    await vi.advanceTimersByTimeAsync(10000);
    expect((await result).message).toContain('startup timed out');
    expect(server.isConnected).toBe(false);
    expect(server.lastError).toContain('retry in Settings');
    expect(mocks.close).toHaveBeenCalled();
    expect(mocks.transportClose).toHaveBeenCalled();
  });

  it('uses one deadline across handshake and tool discovery', async () => {
    mocks.connect.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 6000)));
    mocks.listTools.mockImplementation(() => new Promise(() => {}));
    const server = connection();
    const result = server.connect().catch(error => error as Error);
    await vi.advanceTimersByTimeAsync(10000);
    expect((await result).message).toContain('startup timed out');
    expect(server.getTools()).toEqual([]);
  });

  it('bounds shutdown even when the SDK close methods never finish', async () => {
    mocks.connect.mockImplementation(() => new Promise(() => {}));
    mocks.close.mockImplementation(() => new Promise(() => {}));
    mocks.transportClose.mockImplementation(() => new Promise(() => {}));
    const server = connection();
    const result = server.connect().catch(error => error as Error);
    await vi.advanceTimersByTimeAsync(14500);
    expect((await result).message).toContain('startup timed out');
    expect(server.isConnected).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels pending startup on shutdown and ignores late transport completion', async () => {
    let finish!: () => void;
    mocks.connect.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const server = connection();
    const result = server.connect().catch(error => error as Error);
    await server.disconnect();
    expect((await result).message).toContain('closed');
    finish();
    await Promise.resolve(); await Promise.resolve();
    expect(mocks.listTools).not.toHaveBeenCalled();
    expect(server.isConnected).toBe(false);
  });
});
