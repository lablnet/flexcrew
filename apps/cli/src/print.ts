import { AgentConfig } from '@flexcrew/core/types/core.js';
import { bootstrapAgent } from '@flexcrew/core';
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

  let failed = false;
  try {
    await agent.invoke(query, undefined, config.maxTurns ?? 25);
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
  } catch (e: unknown) {
    failed = true;
    const msg = e instanceof Error ? e.message : String(e);
    if (format === 'json') {
      console.log(JSON.stringify({ error: msg }));
    } else {
      console.error(`Error: ${msg}`);
    }
  } finally {
    await mcpHost.shutdown();
  }

  process.exit(failed ? 1 : 0);
}