import { CodingAgent } from '../agent/CodingAgent.js';
import { McpManager } from '../services/mcpManager.js';

export class McpHost {
  readonly manager: McpManager;

  constructor(projectRoot: string) {
    this.manager = new McpManager(projectRoot);
  }

  async initialLoad(agent: CodingAgent): Promise<void> {
    await this.manager.loadAll();
    agent.applyMcpTools(this.manager);
  }

  async reload(agent: CodingAgent): Promise<string> {
    await this.manager.reload();
    agent.applyMcpTools(this.manager);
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
    await this.manager.disconnectAll();
  }
}