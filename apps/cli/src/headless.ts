import readline from 'readline';
import { AgentConfig } from '@flexcrew/core/types/core.js';
import { bootstrapAgent } from '@flexcrew/core';
import { attachFilesToAgent } from './attach.js';

export async function runHeadless(
  config: AgentConfig,
  initialQuery?: string,
  attachPaths: string[] = [],
): Promise<void> {
  config.headless = true;
  const { agent, mcpHost } = await bootstrapAgent(config);
  attachFilesToAgent(agent, config, attachPaths);

  const executeQuery = async (query: string): Promise<boolean> => {
    console.log(`› ${query}`);
    try {
      await agent.invoke(query, undefined, config.maxTurns ?? 25, {
        callbacks: [
          {
            handleToolStart(tool: { name?: string }) {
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
      return true;
    } catch (e: unknown) {
      console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  if (initialQuery) {
    const ok = await executeQuery(initialQuery);
    await mcpHost.shutdown();
    process.exit(ok ? 0 : 1);
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '› '
  });

  rl.prompt();

  let inFlight: Promise<void> = Promise.resolve();
  rl.on('line', (line) => {
    rl.pause();
    inFlight = inFlight.then(async () => {
      const query = line.trim();
      if (query === 'exit' || query === 'quit' || query === '/exit' || query === '/quit') {
        rl.close();
        return;
      }
      if (query) {
        await executeQuery(query);
      }
      rl.resume();
      rl.prompt();
    });
  });

  rl.on('close', () => {
    void inFlight.finally(async () => {
      await mcpHost.shutdown();
      console.log('\nSession ended.');
      process.exit(0);
    });
  });
}