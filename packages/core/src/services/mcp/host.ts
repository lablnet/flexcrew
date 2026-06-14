import { AgentRuntime } from '../../types/agent_runtime.js';
import { McpManager } from './manager.js';

export class McpHost {
  readonly manager: McpManager;
  private applied = new WeakMap<AgentRuntime, number>();
  private backgroundGeneration = 0;
  private backgroundError: string | undefined;

  /** Call only at a turn boundary; connections never mutate an active graph. */
  applyAvailableTools(agent: AgentRuntime): void {
    if (this.applied.get(agent) === this.manager.toolRevision) return;
    agent.applyMcpTools(this.manager);
    this.applied.set(agent, this.manager.toolRevision);
  }

  startBackground(): void {
    const generation = ++this.backgroundGeneration;
    this.backgroundError = undefined;
    void this.manager.loadAll().catch((error: unknown) => {
      if (generation !== this.backgroundGeneration) return;
      this.backgroundError = error instanceof Error ? error.message : String(error);
    });
  }

  getStartupError(): string | undefined { return this.backgroundError; }

  constructor(projectRoot: string) {
    this.manager = new McpManager(projectRoot);
  }

  async initialLoad(agent: AgentRuntime): Promise<void> {
    await this.manager.loadAll();
    this.applyAvailableTools(agent);
  }

  async reload(agent: AgentRuntime): Promise<string> {
    await this.manager.reload();
    this.applyAvailableTools(agent);
    const connected = this.manager.loaded.length;
    const toolCount = this.manager.getTools().length;
    const errors = this.manager.getErrors();
    let msg = `Reloaded ${connected} MCP server(s), ${toolCount} tool(s).`;
    if (errors.length > 0) {
      msg += ` ${errors.length} server(s) failed: ${errors.join('; ')}`;
    }
    return msg;
  }

  async shutdown(): Promise<void> {
    this.backgroundGeneration++;
    await this.manager.disconnectAll();
  }
}