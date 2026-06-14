import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  addMcpServer,
  getLocalMcpConfigPath,
  getMcpConfigPath,
  getMcpServer,
  getMcpServerScope,
  listMcpServers,
  loadMcpConfig,
  removeMcpServer,
  upsertMcpServer,
} from '../../../src/services/mcp/store.js';

describe('mcpStore', () => {
  let tmpHome: string;
  const prevHome = process.env.FLEXCREW_HOME;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-home-'));
    process.env.FLEXCREW_HOME = tmpHome;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = prevHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('adds, lists, gets, and removes MCP servers', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-'));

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
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-upsert-'));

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
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-empty-'));
    expect(loadMcpConfig(root)).toEqual({ mcpServers: {} });
    expect(listMcpServers(root)).toEqual({});
    expect(getMcpServer(root, 'nope')).toBeUndefined();
  });

  it('merges global and local configs with local overriding global', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-merge-'));

    addMcpServer(root, 'shared', { command: 'echo', args: ['global'] }, 'global');
    addMcpServer(root, 'shared', { command: 'echo', args: ['local'] }, 'local');
    addMcpServer(root, 'local-only', { command: 'echo', args: ['only'] }, 'local');

    const servers = listMcpServers(root);
    expect(servers.shared).toMatchObject({ command: 'echo', args: ['local'] });
    expect(servers['local-only']).toBeDefined();
    expect(getMcpServerScope(root, 'shared')).toBe('local');
    expect(getMcpServerScope(root, 'local-only')).toBe('local');

    expect(removeMcpServer(root, 'shared')).toBe(true);
    expect(getMcpServer(root, 'shared')).toMatchObject({ args: ['global'] });
    expect(getMcpServerScope(root, 'shared')).toBe('global');

    expect(removeMcpServer(root, 'shared', 'global')).toBe(true);
    expect(getMcpServer(root, 'shared')).toBeUndefined();
    expect(fs.existsSync(getLocalMcpConfigPath(root))).toBe(true);
  });

  it('shares global servers across different project workspaces', () => {
    const rootA = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-a-'));
    const rootB = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-mcp-b-'));

    addMcpServer(rootA, 'github', { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] }, 'global');

    expect(listMcpServers(rootB).github).toBeDefined();
    expect(getMcpServerScope(rootB, 'github')).toBe('global');
  });
});