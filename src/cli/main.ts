import { Command as CommanderCommand } from 'commander';
import { ConfigManager } from '../config/loader.js';
import { runHeadless } from './headless.js';
import { runTui } from './tui.js';

export function main(): void {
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

  if (config.headless || !process.stdout.isTTY) {
    const initialQuery = args.length > 0 ? args.join(' ') : undefined;
    runHeadless(config, initialQuery);
    return;
  }

  runTui(config);
}