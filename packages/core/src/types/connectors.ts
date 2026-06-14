import type { MCPTransportType, McpConfigScope } from './mcp.js';

export type ConnectorCategory =
  'development' | 'workspace' | 'communication' | 'knowledge' | 'database' | 'custom';

export interface ConnectorCredentialField {
  key: string;
  label: string;
  placeholder?: string;
  type: 'secret' | 'text';
  required: boolean;
  helpText?: string;
  defaultValue?: string;
  externalLink?: {
    label: string;
    url: string;
  };
}

export interface ConnectorSetupStep {
  step: number;
  title: string;
  instruction: string;
  link?: {
    label: string;
    url: string;
  };
}

export interface ConnectorPreset {
  id: string;
  name: string;
  icon: string;
  category: ConnectorCategory;
  description: string;
  capabilities: string[];
  transport: MCPTransportType;
  command?: string;
  defaultArgs?: string[];
  defaultUrl?: string;
  fields: ConnectorCredentialField[];
  setupGuide: {
    overview: string;
    steps: ConnectorSetupStep[];
  };
}

export interface ConnectorInstance {
  name: string;
  presetId?: string;
  scope: McpConfigScope;
  transport: MCPTransportType;
  command?: string;
  args?: string[];
  cwd?: string;
  url?: string;
  secretNames: string[];
  connected: boolean;
  tools: number;
  failed: boolean;
  error?: string;
}

export interface ConnectorInstallInput {
  name: string;
  presetId?: string;
  scope: McpConfigScope;
  transport: MCPTransportType;
  command?: string;
  args?: string[];
  cwd?: string;
  url?: string;
  secrets?: Record<string, string>;
  oauth?: import('./mcp.js').ConnectorOAuthConfig;
  revision?: string;
}

export interface ConnectorTestResult {
  ok: boolean;
  toolCount: number;
  toolNames: string[];
  error?: string;
}
