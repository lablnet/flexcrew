import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  addMcpServer,
  getMcpConfigPath,
  getMcpServer,
  listMcpServers,
  loadMcpConfig,
  removeMcpServer,
  upsertMcpServer,
} from '../../../src/services/mcp/store.js';

describe('mcpStore', () => {
  it('adds, lists, gets, and removes MCP servers', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-mcp-'));

    addMcpServer(root, 'notion', {
      transport: 'http',
      url: 'https://mcp.notion.com/mcp',
      headers: { Authorization: 'Bearer test' },
    });

    addMcpServer(root, 'local', {
      command: 'npx',
      args: ['-y', 'some-mcp-server'],
      env: { API_KEY: 'abc' },
    });

    const servers = listMcpServers(root);
    expect(Object.keys(servers).sort()).toEqual(['local', 'notion']);

    const notion = getMcpServer(root, 'notion');
    expect(notion).toMatchObject({
      transport: 'http',
      url: 'https://mcp.notion.com/mcp',
      headers: { Authorization: 'Bearer test' },
    });

    const local = getMcpServer(root, 'local');
    expect(local).toMatchObject({
      transport: 'stdio',
      command: 'npx',
      args: ['-y', 'some-mcp-server'],
      env: { API_KEY: 'abc' },
    });

    const configPath = getMcpConfigPath(root);
    expect(fs.existsSync(configPath)).toBe(true);
    const saved = loadMcpConfig(root);
    expect(saved.mcpServers?.notion.transport).toBe('http');

    expect(removeMcpServer(root, 'missing')).toBe(false);
    expect(removeMcpServer(root, 'local')).toBe(true);
    expect(listMcpServers(root)).toEqual({
      notion: expect.objectContaining({ url: 'https://mcp.notion.com/mcp' }),
    });

    expect(() => addMcpServer(root, 'notion', { command: 'echo' })).toThrow(/already exists/);
  });

  it('upserts existing servers and normalizes legacy configs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-mcp-upsert-'));

    addMcpServer(root, 'remote', { url: 'https://old.example/mcp' });
    upsertMcpServer(root, 'remote', {
      transport: 'sse',
      url: 'https://new.example/sse',
    });

    const remote = getMcpServer(root, 'remote');
    expect(remote).toMatchObject({
      transport: 'sse',
      url: 'https://new.example/sse',
    });

    const saved = loadMcpConfig(root);
    expect(saved.mcpServers?.remote.transport).toBe('sse');
  });

  it('returns empty config for missing mcp.json', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-mcp-empty-'));
    expect(loadMcpConfig(root)).toEqual({ mcpServers: {} });
    expect(listMcpServers(root)).toEqual({});
    expect(getMcpServer(root, 'nope')).toBeUndefined();
  });
});