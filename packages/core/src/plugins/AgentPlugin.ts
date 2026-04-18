import { StructuredTool } from '@langchain/core/tools';
import { Command } from '../commands/base.js';
import { PluginContext, PluginManifest } from '../types/plugin.js';

export abstract class AgentPlugin {
  abstract manifest: PluginManifest;

  commands(): Command[] {
    return [];
  }

  tools(): StructuredTool[] {
    return [];
  }

  async onLoad(_ctx: PluginContext): Promise<void> {
    // optional lifecycle hook
  }
}