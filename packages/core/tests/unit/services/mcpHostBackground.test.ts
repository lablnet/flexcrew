import { describe, expect, it, vi } from 'vitest';
import { McpHost } from '../../../src/services/mcp/host.js';
import type { AgentRuntime } from '../../../src/types/agent_runtime.js';

describe('background MCP activation', () => {
  it('applies snapshots only when explicitly requested at a turn boundary', async () => {
    const host = new McpHost('/fixture');
    let finish!: () => void;
    vi.spyOn(host.manager, 'loadAll').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const revision = vi.spyOn(host.manager, 'toolRevision', 'get').mockReturnValue(0);
    const applyMcpTools = vi.fn();
    const agent = { applyMcpTools } as unknown as AgentRuntime;
    host.startBackground();
    expect(applyMcpTools).not.toHaveBeenCalled();
    host.applyAvailableTools(agent);
    host.applyAvailableTools(agent);
    expect(applyMcpTools).toHaveBeenCalledTimes(1);
    revision.mockReturnValue(1);
    finish();
    await Promise.resolve();
    expect(applyMcpTools).toHaveBeenCalledTimes(1);
    host.applyAvailableTools(agent);
    expect(applyMcpTools).toHaveBeenCalledTimes(2);
  });

  it('contains background discovery errors without rejecting startup', async () => {
    const host = new McpHost('/fixture');
    vi.spyOn(host.manager, 'loadAll').mockRejectedValue(new Error('Invalid MCP configuration'));
    host.startBackground();
    await Promise.resolve();
    expect(host.getStartupError()).toBe('Invalid MCP configuration');
    await host.shutdown();
  });
});
