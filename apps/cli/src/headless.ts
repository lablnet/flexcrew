import readline from 'readline';
import { AgentConfig } from '@agentbuild/core/types/core.js';
import { bootstrapAgent } from '@agentbuild/core/services/bootstrap/agentBootstrap.js';
import { attachFilesToAgent } from './attach.js';

export async function runHeadless(
  config: AgentConfig,
  initialQuery?: string,
  attachPaths: string[] = [],
): Promise<void> {
  config.headless = true;
  const { agent, mcpHost } = await bootstrapAgent(config);
  attachFilesToAgent(agent, config, attachPaths);

  const executeQuery = async (query: string) => {
    console.log(`› ${query}`);
    try {
      await agent.invoke(query, undefined, 25, {
        callbacks: [
          {
            handleToolStart(tool: any) {
              console.log(`[Executing tool: ${tool.name || 'tool'}...]`);
            }
          }
        ]
      });
      const assistant = agent.getLastAiContent();
      if (assistant) {
        console.log(`\n${assistant}\n`);
      }
      agent.saveHistory();
    } catch (e: any) {
      console.error(`Error: ${e.message || e}`);
    }
  };

  if (initialQuery) {
    await executeQuery(initialQuery);
    await mcpHost.shutdown();
    process.exit(0);
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '› '
  });

  rl.prompt();

  rl.on('line', async (line) => {
    const query = line.trim();
    if (query === 'exit' || query === 'quit' || query === '/exit' || query === '/quit') {
      rl.close();
      return;
    }
    if (query) {
      await executeQuery(query);
    }
    rl.prompt();
  });

  rl.on('close', () => {
    void mcpHost.shutdown();
    console.log('\nSession ended.');
    process.exit(0);
  });
}