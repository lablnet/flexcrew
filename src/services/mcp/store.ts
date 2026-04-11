import * as fs from 'fs';
import * as path from 'path';
import {
  MCPConfigFile,
  MCPServerConfig,
  normalizeMcpServerConfig,
} from '../../types/mcp.js';

export function getMcpConfigPath(projectRoot: string): string {
  return path.join(projectRoot, '.agentbuild', 'mcp.json');
}

export function ensureMcpDir(projectRoot: string): void {
  const dir = path.join(projectRoot, '.agentbuild');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function loadMcpConfig(projectRoot: string): MCPConfigFile {
  const configPath = getMcpConfigPath(projectRoot);
  if (!fs.existsSync(configPath)) {
    return { mcpServers: {} };
  }
  const raw = fs.readFileSync(configPath, { encoding: 'utf-8' });
  const parsed = JSON.parse(raw) as MCPConfigFile;
  const servers = parsed.mcpServers || {};
  const normalized: Record<string, MCPServerConfig> = {};
  for (const [name, cfg] of Object.entries(servers)) {
    normalized[name] = normalizeMcpServerConfig(cfg);
  }
  return { mcpServers: normalized };
}

export function saveMcpConfig(projectRoot: string, config: MCPConfigFile): void {
  ensureMcpDir(projectRoot);
  const configPath = getMcpConfigPath(projectRoot);
  const servers = config.mcpServers || {};
  const normalized: Record<string, MCPServerConfig> = {};
  for (const [name, cfg] of Object.entries(servers)) {
    normalized[name] = normalizeMcpServerConfig(cfg);
  }
  fs.writeFileSync(
    configPath,
    JSON.stringify({ mcpServers: normalized }, null, 2) + '\n',
    { encoding: 'utf-8' }
  );
}

export function listMcpServers(projectRoot: string): Record<string, MCPServerConfig> {
  return loadMcpConfig(projectRoot).mcpServers || {};
}

export function getMcpServer(projectRoot: string, name: string): MCPServerConfig | undefined {
  return listMcpServers(projectRoot)[name];
}

export function addMcpServer(
  projectRoot: string,
  name: string,
  config: MCPServerConfig
): void {
  const current = loadMcpConfig(projectRoot);
  const servers = { ...(current.mcpServers || {}) };
  if (servers[name]) {
    throw new Error(`MCP server "${name}" already exists. Remove it first or pick another name.`);
  }
  servers[name] = normalizeMcpServerConfig(config);
  saveMcpConfig(projectRoot, { mcpServers: servers });
}

export function removeMcpServer(projectRoot: string, name: string): boolean {
  const current = loadMcpConfig(projectRoot);
  const servers = { ...(current.mcpServers || {}) };
  if (!servers[name]) {
    return false;
  }
  delete servers[name];
  saveMcpConfig(projectRoot, { mcpServers: servers });
  return true;
}

export function upsertMcpServer(
  projectRoot: string,
  name: string,
  config: MCPServerConfig
): void {
  const current = loadMcpConfig(projectRoot);
  const servers = { ...(current.mcpServers || {}) };
  servers[name] = normalizeMcpServerConfig(config);
  saveMcpConfig(projectRoot, { mcpServers: servers });
}