import { AgentRuntime } from '../types/agent_runtime.js';
import { CommandRegistry } from '../commands/base.js';
import { BUILTIN_COMMANDS } from '../commands/index.js';
import { PluginManager } from './PluginManager.js';

export class PluginHost {
  readonly manager: PluginManager;
  readonly registry: CommandRegistry;

  constructor(projectRoot: string, pluginDirs: string[] = []) {
    this.manager = new PluginManager(projectRoot, pluginDirs);
    this.registry = new CommandRegistry();
    for (const cmd of BUILTIN_COMMANDS) {
      this.registry.register(cmd);
    }
  }

  async initialLoad(agent: AgentRuntime): Promise<void> {
    await this.manager.loadAll(agent.workspace);
    this.registerPluginCommands();
    agent.applyExtensions(this.manager);
  }

  async reload(agent: AgentRuntime): Promise<string> {
    await this.manager.reload(agent.workspace);
    this.registry.clearPlugins();
    this.registerPluginCommands();
    agent.applyExtensions(this.manager);
    const count = this.manager.loaded.length;
    const skillCount = this.manager.loaded.reduce((n, p) => n + p.skills.length, 0);
    const toolCount = this.manager.getTools().length;
    return `Reloaded ${count} plugin(s), ${skillCount} skill(s), ${toolCount} tool(s).`;
  }

  private registerPluginCommands(): void {
    for (const cmd of this.manager.getCommands()) {
      this.registry.registerPlugin(cmd);
    }
  }
}