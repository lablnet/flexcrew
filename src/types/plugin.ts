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
}

export interface LoadedPlugin {
  manifest: PluginManifest;
  source: string;
  commands: Command[];
  tools: StructuredTool[];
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