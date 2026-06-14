import { beforeEach, describe, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ servers: {} as Record<string, { command: string }>, started: [] as string[], completions: new Map<string, () => void>(), failures: new Set<string>() }));
vi.mock('../../../src/services/mcp/store.js', () => ({ listMcpServers: () => fixture.servers }));
vi.mock('../../../src/tools/mcp/mcpToolFactory.js', () => ({ createMcpLangChainTools: (connection: { serverName: string }) => [{ name: connection.serverName }] }));
vi.mock('../../../src/services/mcp/client.js', () => ({ McpConnection: class {
  isConnected = false;
  constructor(readonly serverName: string) {}
  async connect() {
    fixture.started.push(this.serverName);
    await new Promise<void>(resolve => fixture.completions.set(this.serverName, resolve));
    if (fixture.failures.has(this.serverName)) throw new Error('Fixture connection failed');
    this.isConnected = true;
  }
  async disconnect() { this.isConnected = false; }
  getTools() { return []; }
} }));
import { McpManager } from '../../../src/services/mcp/manager.js';

describe('independent MCP startup', () => {
  beforeEach(() => { fixture.failures.clear(); fixture.started.length = 0; fixture.completions.clear(); fixture.servers = { slow: { command: 'slow' }, healthy: { command: 'healthy' } }; });

  it('starts healthy servers without waiting for a slow server and preserves deterministic tool order', async () => {
    const manager = new McpManager('/fixture');
    const pending = manager.loadAll();
    await Promise.resolve(); await Promise.resolve();
    expect(fixture.started).toEqual(['slow', 'healthy']);
    fixture.completions.get('healthy')!();
    await Promise.resolve(); await Promise.resolve();
    expect(manager.getTools().map(tool => tool.name)).toEqual(['healthy']);
    expect(manager.getConnectionStatus('slow')).toBe('connecting');
    fixture.completions.get('slow')!();
    await pending;
    expect(manager.getTools().map(tool => tool.name)).toEqual(['slow', 'healthy']);
  });

  it('does not republish tools when a retired startup finishes after shutdown', async () => {
    const manager = new McpManager('/fixture');
    const pending = manager.loadAll();
    await Promise.resolve(); await Promise.resolve();
    await manager.disconnectAll();
    for (const finish of fixture.completions.values()) finish();
    await pending;
    expect(manager.getTools()).toEqual([]);
    expect(manager.loaded).toEqual([]);
  });
  it('limits 100 servers to five handshakes and cancels queued work on shutdown', async () => {
    fixture.servers = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`server-${i}`, { command: 'fixture' }]));
    const manager = new McpManager('/fixture');
    const pending = manager.loadAll();
    await Promise.resolve(); await Promise.resolve();
    expect(fixture.started).toHaveLength(5);
    expect(manager.getConnectionStatus('server-5')).toBe('queued');
    fixture.completions.get('server-0')!();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(fixture.started).toHaveLength(6);
    expect(manager.getTools().map(tool => tool.name)).toEqual(['server-0']);
    await manager.disconnectAll();
    for (const finish of fixture.completions.values()) finish();
    await pending;
    expect(fixture.started).toHaveLength(6);
    expect(manager.getTools()).toEqual([]);
  });

  it('reports a failed connection while retaining healthy tools', async () => {
    fixture.failures.add('slow');
    const manager = new McpManager('/fixture');
    const pending = manager.loadAll();
    await Promise.resolve(); await Promise.resolve();
    for (const finish of fixture.completions.values()) finish();
    await pending;
    expect(manager.getConnectionStatus('slow')).toBe('failed');
    expect(manager.getConnectionStatus('healthy')).toBe('connected');
    expect(manager.getTools().map(tool => tool.name)).toEqual(['healthy']);
    expect(manager.getErrors()).toEqual(['Fixture connection failed']);
  });

  it('discards retired configuration results when reloading during discovery', async () => {
    const manager = new McpManager('/fixture');
    const oldLoad = manager.loadAll();
    await Promise.resolve(); await Promise.resolve();
    const oldFinishes = [...fixture.completions.values()];
    fixture.servers = { replacement: { command: 'fixture' } };
    const newLoad = manager.reload();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    fixture.completions.get('replacement')!();
    await newLoad;
    oldFinishes.forEach(finish => finish());
    await oldLoad;
    expect(manager.getTools().map(tool => tool.name)).toEqual(['replacement']);
    expect(manager.loaded.map(connection => connection.serverName)).toEqual(['replacement']);
  });

});
