import { Command as CommanderCommand } from 'commander';
import { ConfigManager } from '../config/loader.js';
import { resolveSessionName } from '../services/sessionResolver.js';
import { runHeadless } from './headless.js';
import { runTui } from './tui.js';
import { runPrint, OutputFormat } from './print.js';
import { readStdinIfAvailable } from './stdin.js';

export function main(): void {
  const program = new CommanderCommand();

  program
    .name('agentbuild')
    .description('AgentBuild — A model-agnostic coding agent CLI (Claude Desktop / Grok Build style)')
    .option('--model -m <model>', 'Model string, e.g. openai:gpt-4o, anthropic:claude-3-5-sonnet, ollama:llama3')
    .option('--project <path>', 'Project root directory (defaults to current dir)')
    .option('--no-stream', 'Disable streaming (if supported by provider)')
    .option('--auto-approve-edits', 'Auto-approve file edits (use with caution)')
    .option('--headless', 'Run in headless non-interactive mode')
    .option('-p, --print', 'Print response and exit (implies headless)')
    .option('-c, --continue', 'Continue the most recent saved session')
    .option('-r, --resume <name>', 'Resume a named session')
    .option('-n, --name <session>', 'Name for this session')
    .option('--output-format <format>', 'Output format for --print: text or json', 'text')
    .option('--yes -y', 'Auto-approve all actions')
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

  if (options.model) config.model = options.model;
  if (options.noStream) config.stream = false;
  if (options.autoApproveEdits || options.yes) config.autoApproveEdits = true;
  if (options.yes) config.autoApproveShell = true;

  config.sessionName = resolveSessionName(config, {
    continueLast: options.continue,
    resumeName: options.resume,
  });
  if (options.name) config.sessionName = options.name;

  const printMode = options.print === true;
  if (printMode || options.headless) config.headless = true;

  void (async () => {
    let query = args.length > 0 ? args.join(' ') : '';
    if (!query) {
      const stdin = await readStdinIfAvailable();
      if (stdin) query = stdin;
    }

    if (printMode) {
      if (!query) {
        console.error('Error: --print requires a query argument or piped stdin.');
        process.exit(1);
      }
      const format = (options.outputFormat === 'json' ? 'json' : 'text') as OutputFormat;
      await runPrint(config, query, format);
      return;
    }

    if (config.headless || !process.stdout.isTTY) {
      await runHeadless(config, query || undefined);
      return;
    }

    runTui(config);
  })();
}