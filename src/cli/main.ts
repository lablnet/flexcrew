import { Command as CommanderCommand } from 'commander';
import { ConfigManager } from '../config/loader.js';
import { effortToTemperature } from '../config/effort.js';
import { resolveSessionName } from '../services/sessionResolver.js';
import { ensureWorktree } from '../services/worktree.js';
import { formatDoctorReport, runDoctor } from '../services/doctor.js';
import { formatAuthStatus, getAuthStatus } from '../services/auth.js';
import { EffortLevel } from '../types/core.js';
import { runHeadless } from './headless.js';
import { runTui } from './tui.js';
import { runPrint, OutputFormat } from './print.js';
import { readStdinIfAvailable } from './stdin.js';
import { registerMcpCommands } from './mcp.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

function applyCliOverrides(config: ReturnType<typeof ConfigManager.loadFromEnv>, options: Record<string, any>): void {
  if (options.model) config.model = options.model;
  if (options.noStream) config.stream = false;
  if (options.autoApproveEdits || options.yes) config.autoApproveEdits = true;
  if (options.yes) config.autoApproveShell = true;
  if (options.effort) {
    config.effort = options.effort as EffortLevel;
    const temp = effortToTemperature(config.effort);
    if (temp !== undefined) config.temperature = temp;
  }
  if (options.maxTurns) config.maxTurns = parseInt(options.maxTurns, 10);
  if (options.maxBudgetUsd) config.maxBudgetUsd = parseFloat(options.maxBudgetUsd);
  if (options.appendSystemPrompt) config.appendSystemPrompt = options.appendSystemPrompt;
  if (options.verbose) config.verbose = true;
  if (options.allowedTools) {
    config.allowedTools = options.allowedTools.split(',').map((s: string) => s.trim());
  }
  if (options.disallowedTools) {
    config.disallowedTools = options.disallowedTools.split(',').map((s: string) => s.trim());
  }
  if (options.addDir) {
    config.extraDirs = options.addDir.split(',').map((s: string) => s.trim());
  }
  if (options.pluginDir) {
    const dirs = Array.isArray(options.pluginDir) ? options.pluginDir : [options.pluginDir];
    config.pluginDirs = dirs.map((s: string) => s.trim());
  }
}

function collectPluginDir(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

export function main(): void {
  const program = new CommanderCommand();

  program
    .name('agentbuild')
    .description('AgentBuild — A model-agnostic coding agent CLI')
    .option('--model -m <model>', 'Model string (provider:model)')
    .option('--project <path>', 'Project root directory')
    .option('--no-stream', 'Disable streaming')
    .option('--auto-approve-edits', 'Auto-approve file edits')
    .option('--headless', 'Run without TUI')
    .option('-p, --print', 'Print response and exit')
    .option('-c, --continue', 'Continue last session')
    .option('-r, --resume <name>', 'Resume named session')
    .option('-n, --name <session>', 'Session name')
    .option('-w, --worktree <name>', 'Run in an isolated git worktree')
    .option('--effort <level>', 'Reasoning effort: low, medium, high')
    .option('--max-turns <n>', 'Max agent tool turns')
    .option('--max-budget-usd <amount>', 'Stop after estimated USD spend')
    .option('--append-system-prompt <text>', 'Extra system prompt rules')
    .option('--allowed-tools <list>', 'Comma-separated allowed tool names')
    .option('--disallowed-tools <list>', 'Comma-separated denied tool names')
    .option('--add-dir <paths>', 'Comma-separated extra readable directories')
    .option('--plugin-dir <path>', 'Load plugin directory at runtime (repeatable, like claude --plugin-dir)', collectPluginDir, [])
    .option('--verbose', 'Verbose agent output')
    .option('--output-format <format>', 'text or json (with --print)', 'text')
    .option('--yes -y', 'Auto-approve all actions')
    .argument('[query...]', 'Initial query')
    .option('--version', 'Print version');

  program
    .command('doctor')
    .description('Diagnose install and configuration')
    .option('--project <path>', 'Project root')
    .action((opts) => {
      const root = opts.project || process.cwd();
      const config = ConfigManager.loadFromEnv(root);
      const report = formatDoctorReport(root, config.model);
      console.log(report.replace(/\[(bold|green|yellow|red|dim|cyan)\]/g, '').replace(/\[\/\w+\]/g, ''));
      const checks = runDoctor(root, config.model);
      process.exit(checks.every(c => c.ok || c.name.includes('optional')) ? 0 : 1);
    });

  program
    .command('auth')
    .description('Authentication helpers')
    .command('status')
    .description('Show API key status')
    .option('--project <path>', 'Project root')
    .action((opts) => {
      const config = ConfigManager.loadFromEnv(opts.project || process.cwd());
      console.log(formatAuthStatus(getAuthStatus(config.model)).replace(/\[[^\]]+\]/g, ''));
    });

  registerMcpCommands(program);

  program
    .command('update')
    .description('Check for updates')
    .action(() => {
      const pkgPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../package.json');
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, { encoding: 'utf-8' }));
        console.log(`AgentBuild ${pkg.version}`);
        console.log('To update: git pull && pnpm install && pnpm build');
      } catch {
        console.log('AgentBuild 0.1.0 — run git pull && pnpm install && pnpm build to update');
      }
    });

  program.parse(process.argv);
  const options = program.opts();
  const args = program.args;

  if (options.version) {
    console.log('agentbuild 0.1.0');
    process.exit(0);
  }

  // Subcommands handled above; if we get here, run the agent
  if (
    process.argv[2] === 'doctor' ||
    process.argv[2] === 'auth' ||
    process.argv[2] === 'update' ||
    process.argv[2] === 'mcp'
  ) {
    return;
  }

  let projectRoot = options.project || process.cwd();

  if (options.worktree) {
    try {
      projectRoot = ensureWorktree(projectRoot, options.worktree);
      if (options.verbose) {
        console.error(`Using worktree: ${projectRoot}`);
      }
    } catch (e: any) {
      console.error(`Worktree error: ${e.message || e}`);
      process.exit(1);
    }
  }

  const config = ConfigManager.loadFromEnv(projectRoot);
  applyCliOverrides(config, options);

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
        console.error('Error: --print requires a query or piped stdin.');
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