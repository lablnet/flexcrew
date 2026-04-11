import { StructuredTool } from '@langchain/core/tools';
import { Command } from '../commands/base.js';
import { Workspace } from '../workspace/Workspace.js';

export interface PluginContext {
  projectRoot: string;
  workspace: Workspace;
}

export interface PluginManifest {
  name: string;
  version?: string;
  description?: string;
  author?: { name?: string };
}

/** On-disk manifest at .agentbuild-plugin/plugin.json (Claude-compatible: .claude-plugin/plugin.json) */
export interface PluginManifestJson {
  name: string;
  description?: string;
  version?: string;
  author?: { name?: string };
}

export interface LoadedPlugin {
  manifest: PluginManifest;
  source: string;
  rootDir: string;
  commands: Command[];
  tools: StructuredTool[];
  skills: Array<{ name: string; path: string; description: string }>;
}

export interface PluginModule {
  manifest?: PluginManifest;
  name?: string;
  version?: string;
  description?: string;
  commands?: Command[];
  tools?: StructuredTool[];
  onLoad?: (ctx: PluginContext) => void | Promise<void>;
}