import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { Workspace } from '../core/workspace.js';

let _workspace: Workspace | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace not set for MCP tools');
  }
  return _workspace;
}

interface MCPServerConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

interface MCPConfigFile {
  mcpServers?: Record<string, MCPServerConfig>;
}

/**
 * Lightweight JSON-RPC 2.0 client for stdio MCP servers
 */
class StdioMCPClient {
  config: MCPServerConfig;
  name: string;
  workspaceRoot: string;

  constructor(name: string, config: MCPServerConfig, workspaceRoot: string) {
    this.name = name;
    this.config = config;
    this.workspaceRoot = workspaceRoot;
  }

  async callTool(toolName: string, args: any): Promise<string> {
    return new Promise<string>((resolve) => {
      try {
        const proc = spawn(this.config.command, this.config.args || [], {
          cwd: this.workspaceRoot,
          env: { ...process.env, ...this.config.env },
          shell: true
        });

        let outputData = '';
        proc.stdout.on('data', (data) => {
          outputData += data.toString();
        });

        // Request tool call
        const request = {
          jsonrpc: '2.0',
          method: 'tools/call',
          id: 1,
          params: {
            name: toolName,
            arguments: args
          }
        };

        proc.stdin.write(JSON.stringify(request) + '\n');
        proc.stdin.end();

        proc.on('close', (code) => {
          try {
            // Find the JSON response block in outputData (sometimes servers print extra logs)
            const lines = outputData.split('\n');
            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                const response = JSON.parse(trimmed);
                if (response.result && response.result.content) {
                  return resolve(JSON.stringify(response.result.content));
                }
              }
            }
            resolve(`[MCP ERROR] Server did not return a valid result. Output: ${outputData}`);
          } catch (e: any) {
            resolve(`[MCP ERROR] Failed to parse server response: ${e.message || e}. Output: ${outputData}`);
          }
        });

        proc.on('error', (e) => {
          resolve(`[MCP ERROR] Server process error: ${e.message || e}`);
        });

      } catch (err: any) {
        resolve(`[MCP ERROR] Connection failed: ${err.message || err}`);
      }
    });
  }
}

export const mcpCallTool = tool(
  async ({ server_name, tool_name, arguments: toolArgs = {} }) => {
    const ws = requireWorkspace();
    const configPath = path.join(ws.root, '.agentbuild', 'mcp.json');
    if (!fs.existsSync(configPath)) {
      return `[ERROR] MCP configuration file not found at: ${configPath}`;
    }

    try {
      const raw = fs.readFileSync(configPath, { encoding: 'utf-8' });
      const config: MCPConfigFile = JSON.parse(raw);
      const servers = config.mcpServers || {};
      const serverConfig = servers[server_name];
      if (!serverConfig) {
        return `[ERROR] MCP server "${server_name}" is not configured. Configured: ${Object.keys(servers).join(', ')}`;
      }

      const client = new StdioMCPClient(server_name, serverConfig, ws.root);
      const result = await client.callTool(tool_name, toolArgs);
      return result;
    } catch (e: any) {
      return `[ERROR] MCP tool execution failed: ${e.message || e}`;
    }
  },
  {
    name: 'mcp_call',
    description: 'Call a tool on an external MCP (Model Context Protocol) server configured in .agentbuild/mcp.json.',
    schema: z.object({
      server_name: z.string().describe('The name of the configured MCP server'),
      tool_name: z.string().describe('The name of the tool to execute on the server'),
      arguments: z.object({}).passthrough().optional().describe('JSON arguments/parameters to pass to the tool')
    })
  }
);

export const MCP_TOOLS = [mcpCallTool];
