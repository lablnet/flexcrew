import * as fs from 'fs';
import { writePrivateFile } from '../settings/store.js';
import {
  MCPConfigFile,
  MCPServerConfig,
  normalizeMcpServerConfig,
} from '../../types/mcp.js';
import {
  getLocalMcpConfigPath,
  getMcpConfigPath as resolveGlobalMcpConfigPath,
  getProjectFlexCrewDir,
  getProjectStoreDir,
} from '../../paths/flexcrewPaths.js';

import { McpConfigScope } from '../../types/mcp.js';

export type { McpConfigScope } from '../../types/mcp.js';

/** User/global MCP config path (~/.flexcrew/projects/<slug>/mcp.json). */
export function getMcpConfigPath(projectRoot: string): string {
  return resolveGlobalMcpConfigPath(projectRoot);
}

/** Project-local MCP config path (<project>/.flexcrew/mcp.json). */
export { getLocalMcpConfigPath };

export function ensureMcpDir(projectRoot: string, scope: McpConfigScope = 'global'): void {
  if (scope === 'local') {
    getProjectFlexCrewDir(projectRoot);
  } else {
    getProjectStoreDir(projectRoot);
  }
}

function readMcpConfigFile(configPath: string): Record<string, MCPServerConfig> {
  if (!fs.existsSync(configPath)) {
    return {};
  }
  const raw = fs.readFileSync(configPath, { encoding: 'utf-8' });
  const parsed = JSON.parse(raw) as MCPConfigFile;
  const servers = parsed.mcpServers || {};
  const normalized: Record<string, MCPServerConfig> = {};
  for (const [name, cfg] of Object.entries(servers)) {
    normalized[name] = normalizeMcpServerConfig(cfg);
  }
  return normalized;
}

function writeMcpConfigFile(configPath: string, servers: Record<string, MCPServerConfig>): void {
  const normalized: Record<string, MCPServerConfig> = {};
  for (const [name, cfg] of Object.entries(servers)) {
    normalized[name] = normalizeMcpServerConfig(cfg);
  }
  writePrivateFile(
    configPath,
    JSON.stringify({ mcpServers: normalized }, null, 2) + '\n'
  );
}

function configPathForScope(projectRoot: string, scope: McpConfigScope): string {
  return scope === 'local'
    ? getLocalMcpConfigPath(projectRoot)
    : getMcpConfigPath(projectRoot);
}

/** Load and merge global + local MCP configs (local entries override global on name conflicts). */
export function loadMcpConfig(projectRoot: string): MCPConfigFile {
  const globalServers = readMcpConfigFile(getMcpConfigPath(projectRoot));
  const localServers = readMcpConfigFile(getLocalMcpConfigPath(projectRoot));
  return { mcpServers: { ...globalServers, ...localServers } };
}

export function saveMcpConfig(
  projectRoot: string,
  config: MCPConfigFile,
  scope: McpConfigScope = 'global'
): void {
  ensureMcpDir(projectRoot, scope);
  writeMcpConfigFile(configPathForScope(projectRoot, scope), config.mcpServers || {});
}

export function listMcpServers(projectRoot: string): Record<string, MCPServerConfig> {
  return loadMcpConfig(projectRoot).mcpServers || {};
}

export function getMcpServer(projectRoot: string, name: string): MCPServerConfig | undefined {
  return listMcpServers(projectRoot)[name];
}

/** Which file defines this server (local wins when present in both). */
export function getMcpServerScope(projectRoot: string, name: string): McpConfigScope | undefined {
  const local = readMcpConfigFile(getLocalMcpConfigPath(projectRoot));
  if (local[name]) return 'local';
  const global = readMcpConfigFile(getMcpConfigPath(projectRoot));
  if (global[name]) return 'global';
  return undefined;
}

export function addMcpServer(
  projectRoot: string,
  name: string,
  config: MCPServerConfig,
  scope: McpConfigScope = 'global'
): void {
  const configPath = configPathForScope(projectRoot, scope);
  const servers = readMcpConfigFile(configPath);
  if (servers[name]) {
    throw new Error(`MCP server "${name}" already exists. Remove it first or pick another name.`);
  }
  servers[name] = normalizeMcpServerConfig(config);
  ensureMcpDir(projectRoot, scope);
  writeMcpConfigFile(configPath, servers);
}

export function removeMcpServer(
  projectRoot: string,
  name: string,
  scope?: McpConfigScope
): boolean {
  const resolvedScope = scope ?? getMcpServerScope(projectRoot, name);
  if (!resolvedScope) return false;

  const configPath = configPathForScope(projectRoot, resolvedScope);
  const servers = readMcpConfigFile(configPath);
  if (!servers[name]) return false;

  delete servers[name];
  writeMcpConfigFile(configPath, servers);
  return true;
}

export function upsertMcpServer(
  projectRoot: string,
  name: string,
  config: MCPServerConfig,
  scope: McpConfigScope = 'global'
): void {
  const configPath = configPathForScope(projectRoot, scope);
  const servers = readMcpConfigFile(configPath);
  servers[name] = normalizeMcpServerConfig(config);
  ensureMcpDir(projectRoot, scope);
  writeMcpConfigFile(configPath, servers);
}
