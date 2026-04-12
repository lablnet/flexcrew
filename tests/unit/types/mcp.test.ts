import { describe, it, expect } from 'vitest';
import {
  getMcpTransport,
  isStdioConfig,
  isHttpConfig,
  normalizeMcpServerConfig,
} from '../../../src/types/mcp.js';

describe('MCP config helpers', () => {
  it('detects stdio transport', () => {
    const cfg = { command: 'npx', args: ['-y', 'server'] };
    expect(getMcpTransport(cfg)).toBe('stdio');
    expect(isStdioConfig(cfg)).toBe(true);
    expect(isHttpConfig(cfg)).toBe(false);
  });

  it('detects http and sse transports', () => {
    const http = { url: 'https://example.com/mcp', transport: 'http' as const };
    const sse = { url: 'https://example.com/sse', transport: 'sse' as const };
    expect(getMcpTransport(http)).toBe('http');
    expect(getMcpTransport(sse)).toBe('sse');
    expect(isHttpConfig(http)).toBe(true);
  });

  it('normalizes configs with explicit transport', () => {
    expect(normalizeMcpServerConfig({ command: 'node', args: ['srv.js'] })).toEqual({
      command: 'node',
      args: ['srv.js'],
      transport: 'stdio',
    });

    expect(
      normalizeMcpServerConfig({ url: 'https://mcp.example.com', transport: 'sse' })
    ).toEqual({
      url: 'https://mcp.example.com',
      transport: 'sse',
    });
  });

  it('defaults http transport when url is present without transport', () => {
    const normalized = normalizeMcpServerConfig({ url: 'https://mcp.example.com' });
    expect(normalized).toMatchObject({ transport: 'http', url: 'https://mcp.example.com' });
  });
});