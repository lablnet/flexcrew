import { AgentConfig } from '@agentbuild/core/types/core.js';
import { bootstrapAgent } from '@agentbuild/core/services/bootstrap/agentBootstrap.js';
import { attachFilesToAgent } from './attach.js';

import { OutputFormat } from './types/output.js';

export type { OutputFormat } from './types/output.js';

export async function runPrint(
  config: AgentConfig,
  query: string,
  format: OutputFormat = 'text',
  attachPaths: string[] = [],
): Promise<void> {
  const { agent, mcpHost } = await bootstrapAgent(config);
  attachFilesToAgent(agent, config, attachPaths);

  try {
    await agent.invoke(query, undefined, 25);
    const content = agent.getLastAiContent();

    if (format === 'json') {
      console.log(JSON.stringify({
        content,
        model: agent.modelName,
        session: agent.sessionName,
      }));
    } else if (content) {
      console.log(content);
    }

    agent.saveHistory();
  } catch (e: any) {
    if (format === 'json') {
      console.log(JSON.stringify({ error: e.message || String(e) }));
      process.exit(1);
    }
    console.error(`Error: ${e.message || e}`);
    process.exit(1);
  } finally {
    await mcpHost.shutdown();
  }

  process.exit(0);
}