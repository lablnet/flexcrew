import { AgentPlugin } from '../../../src/plugins/AgentPlugin.js';
import { Command } from '../../../src/commands/base.js';
import { z } from 'zod';
import { tool } from '@langchain/core/tools';

class HelloCommand extends Command {
  name = 'hello-plugin';
  help = 'Example plugin slash command.';

  async execute(ctx) {
    return '[green]Hello from the example plugin![/green]';
  }
}

const greetSchema = z.object({
  name: z.string().describe('Name to greet'),
});

const greetTool = tool(
  async ({ name }) => `Plugin says hello, ${name}!`,
  {
    name: 'plugin_greet',
    description: 'Example plugin tool that greets someone.',
    schema: greetSchema,
  }
);

export default class HelloPlugin extends AgentPlugin {
  manifest = {
    name: 'hello',
    version: '1.0.0',
    description: 'Example plugin with a slash command and a LangChain tool.',
  };

  commands() {
    return [new HelloCommand()];
  }

  tools() {
    return [greetTool];
  }
}