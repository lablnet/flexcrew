import type { MCPTransportType, McpConfigScope } from '@flexcrew/core/types/mcp.js';
import type { ModelOption } from '@flexcrew/core/services/settings/types.js';
export interface IntegrationSnapshot {
  revision: string;
  projectRoot: string;
  plugins: Array<{
    name: string;
    description?: string;
    version?: string;
    root: string;
    enabled: boolean;
    tools: number;
    skills: number;
  }>;
  servers: Array<{
    name: string;
    presetId?: string;
    scope: McpConfigScope;
    transport: MCPTransportType;
    command?: string;
    args?: string[];
    cwd?: string;
    url?: string;
    secretNames: string[];
    oauth?: import('@flexcrew/core/types/mcp.js').ConnectorOAuthConfig;
    status?: 'queued' | 'connecting' | 'connected' | 'failed' | 'disconnected';
    connected: boolean;
    tools: number;
    failed: boolean;
  }>;
}
export interface McpSettingsInput {
  name: string;
  presetId?: string;
  scope: McpConfigScope;
  transport: MCPTransportType;
  command?: string;
  args?: string[];
  cwd?: string;
  url?: string;
  secrets?: Record<string, string>;
  revision: string;
  oauth?: import('@flexcrew/core/types/mcp.js').ConnectorOAuthConfig | null;
}
export interface OllamaDetection {
  platform: 'darwin' | 'win32' | 'linux';
  state: 'running' | 'installed' | 'not-found' | 'unreachable';
  models: ModelOption[];
  instructions: string;
  downloadUrl: string;
  endpoint: string;
  diagnostic?: string;
}

export interface LocalAgentDetection {
  platform: string;
  apps: Array<{ name: string; installed: boolean }>;
  agents: Array<{
    id: import('@flexcrew/core/services/settings/types.js').LocalAgentId;
    path?: string;
  }>;
}
