import React from 'react';
import { render } from 'ink';
import { Command as CommanderCommand } from 'commander';
import { ConfigManager } from './core/config.js';
import { App } from './ui/App.js';

// Clean screen and enter alternate buffer
function enterAltScreen() {
  process.stdout.write('\x1b[?1049h'); // Enter alternate screen
  process.stdout.write('\x1b[3J\x1b[H\x1b[2J'); // Clear screen and scrollback
}

// Exit alternate buffer
function exitAltScreen() {
  process.stdout.write('\x1b[?1049l'); // Exit alternate screen
}

import readline from 'readline';
import { CodingAgent } from './core/agent.js';

async function runHeadless(config: any, initialQuery?: string) {
  const agent = new CodingAgent(config);
  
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
    console.log('\nSession ended.');
    process.exit(0);
  });
}

export function main() {
  const program = new CommanderCommand();
  
  program
    .name('agentbuild')
    .description('AgentBuild — A model-agnostic coding agent CLI (Claude Desktop / Grok Build style)')
    .option('--model -m <model>', 'Model string, e.g. openai:gpt-4o, anthropic:claude-3-5-sonnet, ollama:llama3')
    .option('--project -p <path>', 'Project root directory (defaults to current dir)')
    .option('--no-stream', 'Disable streaming (if supported by provider)')
    .option('--auto-approve-edits', 'Auto-approve file edits (use with caution)')
    .option('--headless', 'Run in headless non-interactive mode')
    .option('--yes -y', 'Auto-approve all actions (automatically active in headless mode if passed)')
    .argument('[query...]', 'Initial query to run (optional)')
    .option('--version', 'Print version and exit');

  program.parse(process.argv);
  const options = program.opts();
  const args = program.args;

  if (options.version) {
    console.log('agentbuild 0.1.0 (TS Port)');
    process.exit(0);
  }

  // Load configuration
  const projectRoot = options.project || process.cwd();
  const config = ConfigManager.loadFromEnv(projectRoot);

  if (options.model) {
    config.model = options.model;
  }
  if (options.noStream) {
    config.stream = false;
  }
  if (options.autoApproveEdits || options.yes) {
    config.autoApproveEdits = true;
  }
  if (options.yes) {
    config.autoApproveShell = true;
  }
  if (options.headless) {
    config.headless = true;
  }

  // Check if we run in Headless mode
  if (config.headless || !process.stdout.isTTY) {
    const initialQuery = args.length > 0 ? args.join(' ') : undefined;
    runHeadless(config, initialQuery);
    return;
  }

  // Enter alternate buffer
  enterAltScreen();

  const handleExit = () => {
    exitAltScreen();
    console.log('\nSession ended.');
    process.exit(0);
  };

  // Restore terminal on exit signals
  process.on('SIGINT', handleExit);
  process.on('SIGTERM', handleExit);
  process.on('exit', () => {
    process.stdout.write('\x1b[?1049l');
  });

  // Render the Ink App
  try {
    const { waitUntilExit } = render(React.createElement(App, { config }));
    
    waitUntilExit().then(() => {
      handleExit();
    }).catch((e) => {
      exitAltScreen();
      console.error('Fatal TUI error:', e);
      process.exit(1);
    });
  } catch (e) {
    exitAltScreen();
    console.error('Fatal initialization error:', e);
    process.exit(1);
  }
}

// Start Main execution if run directly
const isRunDirectly = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('index.js');
if (isRunDirectly) {
  main();
}
