import { CodingAgent } from '../agent/CodingAgent.js';
import { PluginHost } from '../plugins/PluginHost.js';
import { AgentConfig } from '../types/core.js';

export type OutputFormat = 'text' | 'json';

export async function runPrint(
  config: AgentConfig,
  query: string,
  format: OutputFormat = 'text'
): Promise<void> {
  const host = new PluginHost(config.projectRoot, config.pluginDirs || []);
  const agent = new CodingAgent(config);
  await host.initialLoad(agent);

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
  }

  process.exit(0);
}