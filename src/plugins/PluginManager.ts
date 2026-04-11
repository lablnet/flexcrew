import * as fs from 'fs';
import * as path from 'path';
import { Command } from '../commands/base.js';
import { AgentPlugin } from './AgentPlugin.js';
import { LoadedPlugin, PluginContext, PluginManifest, PluginModule } from '../types/plugin.js';
import { Workspace } from '../workspace/Workspace.js';
import { StructuredTool } from '@langchain/core/tools';

function isCommandLike(value: unknown): value is Command {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    'execute' in value &&
    typeof (value as Command).execute === 'function'
  );
}

function manifestFromModule(mod: PluginModule, fallbackName: string): PluginManifest {
  if (mod.manifest) return mod.manifest;
  return {
    name: mod.name || fallbackName,
    version: mod.version,
    description: mod.description,
  };
}

export class PluginManager {
  private plugins: LoadedPlugin[] = [];
  private projectRoot: string;

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
  }

  get loaded(): LoadedPlugin[] {
    return [...this.plugins];
  }

  getCommands(): Command[] {
    return this.plugins.flatMap(p => p.commands);
  }

  getTools(): StructuredTool[] {
    return this.plugins.flatMap(p => p.tools);
  }

  async loadAll(workspace?: Workspace): Promise<void> {
    this.plugins = [];
    const pluginsDir = path.join(this.projectRoot, '.agentbuild', 'plugins');
    if (!fs.existsSync(pluginsDir)) return;

    const ctx: PluginContext = {
      projectRoot: this.projectRoot,
      workspace: workspace || new Workspace(this.projectRoot, true),
    };

    const entries = fs.readdirSync(pluginsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;

      if (entry.isDirectory()) {
        const indexJs = path.join(pluginsDir, entry.name, 'index.js');
        if (fs.existsSync(indexJs)) {
          await this.loadFile(indexJs, entry.name, ctx);
        }
        continue;
      }

      if (entry.isFile() && entry.name.endsWith('.js')) {
        const name = entry.name.replace(/\.js$/, '');
        await this.loadFile(path.join(pluginsDir, entry.name), name, ctx);
      }
    }
  }

  private async loadFile(filePath: string, fallbackName: string, ctx: PluginContext): Promise<void> {
    try {
      const mod = await import(`file://${filePath}`);
      const loaded = this.normalizeModule(mod, fallbackName, filePath, ctx);
      if (loaded) {
        this.plugins.push(loaded);
      }
    } catch {
      // skip broken plugins
    }
  }

  private normalizeModule(
    mod: { default?: unknown },
    fallbackName: string,
    source: string,
    ctx: PluginContext
  ): LoadedPlugin | null {
    const exported = mod.default;
    if (!exported) return null;

    if (exported instanceof AgentPlugin || (typeof exported === 'object' && exported !== null && 'manifest' in exported && typeof (exported as AgentPlugin).commands === 'function')) {
      const plugin = exported as AgentPlugin;
      void plugin.onLoad(ctx);
      return {
        manifest: plugin.manifest,
        source,
        commands: plugin.commands(),
        tools: plugin.tools(),
      };
    }

    if (isCommandLike(exported)) {
      const cmd = exported as Command;
      return {
        manifest: { name: cmd.name, description: cmd.help },
        source,
        commands: [cmd],
        tools: [],
      };
    }

    const objectPlugin = exported as PluginModule;
    if (typeof objectPlugin === 'object' && objectPlugin !== null) {
      void objectPlugin.onLoad?.(ctx);
      return {
        manifest: manifestFromModule(objectPlugin, fallbackName),
        source,
        commands: objectPlugin.commands || [],
        tools: objectPlugin.tools || [],
      };
    }

    return null;
  }
}