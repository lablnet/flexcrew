import { registerDataHubCommand } from './commands/datahub.js';
import { Command as CommanderCommand } from 'commander';
import { ConfigManager } from '@flexcrew/core/config/loader.js';
import { createConfiguredVmBridge } from '@flexcrew/core/execution/createVmBridge.js';
import { setVmBridge } from '@flexcrew/core/services/bridge/vmBridge.js';
import { isEffortLevel } from '@flexcrew/core/services/llm/effort.js';
import {
  resolveSessionName,
  ensureWorktree,
  formatDoctorReport,
  runDoctor,
  formatAuthStatus,
  getAuthStatus,
} from '@flexcrew/core';
import { runHeadless } from './headless.js';
import { runTui } from './tui.js';
import { runPrint, OutputFormat } from './print.js';
import { combinePrompt, readPipedText, stdinMayStayOpen } from './stdin.js';
import { withoutLeadingSeparator } from './argv.js';
import { resolveAttachPaths } from './attach.js';
import { registerMcpCommands } from './mcp.js';
import { registerConnectorCommands } from './connectors.js';

interface CliOptions {
  model?: string;
  project?: string;
  noStream?: boolean;
  autoApproveEdits?: boolean;
  headless?: boolean;
  print?: boolean;
  continue?: boolean;
  resume?: string;
  name?: string;
  worktree?: string;
  effort?: string;
  maxTurns?: string;
  maxBudgetUsd?: string;
  appendSystemPrompt?: string;
  allowedTools?: string;
  disallowedTools?: string;
  addDir?: string;
  pluginDir?: string | string[];
  verbose?: boolean;
  outputFormat?: string;
  yes?: boolean;
  mode?: string;
  supervisor?: boolean;
  attach?: string | string[];
  version?: boolean;
}

function applyCliOverrides(
  config: ReturnType<typeof ConfigManager.loadFromEnv>,
  options: CliOptions
): void {
  if (options.model) config.model = options.model;
  if (options.noStream) config.stream = false;
  if (options.autoApproveEdits || options.yes) config.autoApproveEdits = true;
  if (options.yes) config.autoApproveShell = true;
  if (options.effort) {
    const effort = options.effort.toLowerCase();
    if (isEffortLevel(effort)) config.effort = effort;
  }
  if (options.maxTurns) {
    const parsed = parseInt(options.maxTurns, 10);
    if (Number.isFinite(parsed) && parsed > 0) config.maxTurns = parsed;
  }
  if (options.maxBudgetUsd) {
    const parsed = parseFloat(options.maxBudgetUsd);
    if (Number.isFinite(parsed) && parsed > 0) config.maxBudgetUsd = parsed;
  }
  if (options.appendSystemPrompt) config.appendSystemPrompt = options.appendSystemPrompt;
  if (options.verbose) config.verbose = true;
  if (options.allowedTools) {
    config.allowedTools = options.allowedTools.split(',').map((s: string) => s.trim()).filter(Boolean);
  }
  if (options.disallowedTools) {
    config.disallowedTools = options.disallowedTools.split(',').map((s: string) => s.trim()).filter(Boolean);
  }
  if (options.addDir) {
    config.extraDirs = options.addDir.split(',').map((s: string) => s.trim()).filter(Boolean);
  }
  if (options.pluginDir) {
    const dirs = Array.isArray(options.pluginDir) ? options.pluginDir : [options.pluginDir];
    config.pluginDirs = dirs.map((s: string) => s.trim());
  }
  if (options.mode === 'cowork' || options.mode === 'build' || options.mode === 'integration') {
    // Keep earlier CLI invocations working while consolidating connected-app work in Cowork.
    config.agentMode = options.mode === 'integration' ? 'cowork' : options.mode;
    config.role = config.agentMode === 'cowork' ? 'cowork' : 'coding';
  }
  if (options.supervisor) config.supervisorEnabled = true;
}

function collectPluginDir(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

async function runAgent(options: CliOptions, queryArgs: string[]): Promise<void> {
  if (options.version) {
    console.log('flexcrew 0.1.0');
    process.exit(0);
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
  setVmBridge(createConfiguredVmBridge());

  config.sessionName = resolveSessionName(config, {
    continueLast: options.continue,
    resumeName: options.resume,
  });
  if (options.name) config.sessionName = options.name;

  const printMode = options.print === true;
  if (printMode || options.headless) config.headless = true;

  const explicitAttach = Array.isArray(options.attach)
    ? options.attach
    : options.attach
      ? [options.attach]
      : [];
  const attachPaths = resolveAttachPaths(explicitAttach, projectRoot);

  let query = queryArgs.length > 0 ? queryArgs.join(' ') : '';
  const usesTui = !config.headless && process.stdout.isTTY;
  // The full-screen app takes no prompt from the command line and needs the terminal's input for itself.
  if (!query || !usesTui) {
    try {
      const piped = await readPipedText({ hasPrompt: query !== '', mayStayOpen: stdinMayStayOpen() });
      query = combinePrompt(query, piped);
    } catch (e: unknown) {
      console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  }

  if (!query && attachPaths.length > 0) {
    query = 'Please review the attached files.';
  }

  if (printMode) {
    if (!query) {
      console.error('Error: --print requires a query or piped stdin.');
      process.exit(1);
    }
    const format = (options.outputFormat === 'json' ? 'json' : 'text') as OutputFormat;
    await runPrint(config, query, format, attachPaths);
    return;
  }

  if (!usesTui) {
    await runHeadless(config, query || undefined, attachPaths);
    return;
  }

  runTui(config);
}

export function main(): void {
  const program = new CommanderCommand();

  program
    .name('flexcrew')
    .description('FlexCrew — Your models. Your tools. Your crew.')
    .option('-m, --model <model>', 'Model string (provider:model)')
    .option('--project <path>', 'Project root directory')
    .option('--no-stream', 'Disable streaming')
    .option('--auto-approve-edits', 'Auto-approve file edits')
    .option('--headless', 'Run without TUI')
    .option('-p, --print', 'Print response and exit')
    .option('-c, --continue', 'Continue last session')
    .option('-r, --resume <name>', 'Resume named session')
    .option('-n, --name <session>', 'Session name')
    .option('-w, --worktree <name>', 'Run in an isolated git worktree')
    .option('--effort <level>', 'How much the model thinks: low, medium, high, xhigh, max (models that support it)')
    .option('--max-turns <n>', 'Max agent tool turns')
    .option('--max-budget-usd <amount>', 'Stop after estimated USD spend')
    .option('--append-system-prompt <text>', 'Extra system prompt rules')
    .option('--allowed-tools <list>', 'Comma-separated allowed tool names')
    .option('--disallowed-tools <list>', 'Comma-separated denied tool names')
    .option('--add-dir <paths>', 'Comma-separated extra readable directories')
    .option(
      '--plugin-dir <path>',
      'Load plugin directory at runtime (repeatable, like claude --plugin-dir)',
      collectPluginDir,
      []
    )
    .option('--verbose', 'Verbose agent output')
    .option('--output-format <format>', 'text or json (with --print)', 'text')
    .option('-y, --yes', 'Auto-approve all actions')
    .option('--mode <mode>', 'Agent mode: build or cowork')
    .option('--supervisor', 'Enable supervisor auto-delegation by task type')
    .option('--attach <paths...>', 'Attach files or directories to the prompt (repeatable)')
    .argument('[query...]', 'Initial query')
    .option('--version', 'Print version')
    .action(async (query: string[]) => {
      await runAgent(program.opts<CliOptions>(), query);
    });

  program
    .command('doctor')
    .description('Diagnose install and configuration')
    .option('--project <path>', 'Project root')
    .action((opts) => {
      const root = opts.project || process.cwd();
      const config = ConfigManager.loadFromEnv(root);
      const report = formatDoctorReport(root, config.model);
      console.log(
        report.replace(/\[(bold|green|yellow|red|dim|cyan)\]/g, '').replace(/\[\/\w+\]/g, '')
      );
      const checks = runDoctor(root, config.model);
      process.exit(checks.every((c) => c.ok || c.name.includes('optional')) ? 0 : 1);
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

  registerConnectorCommands(program);
  registerMcpCommands(program);

  program
    .command('vm')
    .description('Manage native hypervisor microVM (Hypermachine)')
    .option('--status', 'Check native VM status and detected backend')
    .option('--start', 'Boot and verify the native VM, then shut it down')
    .option('--download', 'Install the complete verified macOS ARM64 native runtime')
    .option('--install-local <directory>', 'Install an explicitly selected local native runtime build')
    .action(async (opts) => {
      const { getHypermachine } =
        await import('@flexcrew/core/execution/hypermachine/HypermachineManager.js');
      const { nativeVmStatus } = await import('@flexcrew/core/execution/nativeVmExecutor.js');
      const { VmImageDownloader } =
        await import('@flexcrew/core/execution/hypermachine/VmImageDownloader.js');

      if (opts.installLocal) {
        const { createRuntimeInstaller } = await import('@flexcrew/core/execution/hypermachine/RuntimeInstaller.js');
        try { await createRuntimeInstaller().install({ localDirectory: opts.installLocal }); }
        catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; return; }
      }
      const status = nativeVmStatus();
      const imageStatus = VmImageDownloader.checkStatus();

      console.log(`Native VM Backend: ${status.backend}`);
      console.log(`Readiness: ${status.ready ? 'Ready' : 'Not ready'} (${status.message})`);
      console.log(
        `VM Image Cached: ${imageStatus.isDownloaded ? 'Yes' : 'No'} (${imageStatus.arch})`
      );
      if (imageStatus.imagePath) {
        console.log(`Image Path: ${imageStatus.imagePath}`);
      }

      if (opts.download || (!imageStatus.isDownloaded && opts.start)) {
        console.log('Downloading/verifying VM image...');
        try {
          const path = await VmImageDownloader.ensureImage((downloaded, total) => {
            if (total > 0) {
              const pct = Math.round((downloaded / total) * 100);
              process.stdout.write(
                `\rDownloading image: ${pct}% (${Math.round(downloaded / 1024 / 1024)}MB / ${Math.round(total / 1024 / 1024)}MB)`
              );
            }
          });
          console.log(`\nVM image cached at: ${path}`);
        } catch (e: any) {
          console.error(`\nFailed to install native runtime: ${e.message}`);
          process.exitCode = 1;
          return;
        }
      }

      if (opts.start) {
        const vm = getHypermachine();
        console.log('Booting native microVM...');
        try {
          await vm.ensureStarted();
          console.log(`Native microVM guest verified with ${vm.getBackendName()}!`);
        } catch (e: any) {
          console.error(`Error starting VM: ${e.message}`);
          process.exitCode = 1;
        } finally {
          await vm.stop();
        }
      }
    });

  registerDataHubCommand(program);

  program.parse(withoutLeadingSeparator(process.argv));
}
