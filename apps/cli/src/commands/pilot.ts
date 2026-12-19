import type { Command } from 'commander';

/**
 * `flexcrew pilot`: give Flex Pilot a task in the running FlexCrew app from a terminal, follow it,
 * check it or stop it, or serve it to AI agents over MCP. Everything goes through the app's local
 * connection (Settings › Flex Pilot › "Let other programs use Flex Pilot").
 */
export function registerPilotCommand(program: Command): void {
  const pilot = program.command('pilot').description('Give Flex Pilot a task in the running FlexCrew app');

  pilot
    .command('run <task...>', { isDefault: true })
    .description('Do a task on this computer and wait for it to end (Ctrl+C stops it)')
    .option('--mode <mode>', 'background (default), guide or dry-run')
    .option('--app <name>', 'The app to work in, for example Notes')
    .option('--no-wait', 'Print the task id and return at once')
    .option('--json', 'Print the result as JSON')
    .action(async (words: string[], _opts: unknown, command: Command) => {
      // The main program has its own --mode (the agent's mode): read the merged options, so
      // `flexcrew pilot "…" --mode guide` is never silently run in another mode.
      const opts = command.optsWithGlobals<{ mode?: string; app?: string; wait: boolean; json?: boolean }>();
      const { runPilotTask } = await import('@flexcrew/core/services/flexPilot/remote/pilotCommand.js');
      const interrupted = new AbortController();
      process.once('SIGINT', () => interrupted.abort());
      const code = await runPilotTask(
        { task: words.join(' '), mode: opts.mode, app: opts.app, follow: opts.wait, json: opts.json === true },
        { ...(await terminalDeps()), signal: interrupted.signal },
      );
      process.exit(code);
    });

  pilot
    .command('status [id]')
    .description('How a task is going; without an id, the task running now')
    .option('--json', 'Print as JSON')
    .action(async (id: string | undefined, opts: { json?: boolean }) => {
      const { showPilotStatus } = await import('@flexcrew/core/services/flexPilot/remote/pilotCommand.js');
      process.exit(await showPilotStatus(id, opts.json === true, await terminalDeps()));
    });

  pilot
    .command('stop')
    .description('Stop the task Flex Pilot is doing now')
    .action(async () => {
      const { stopPilotTask } = await import('@flexcrew/core/services/flexPilot/remote/pilotCommand.js');
      process.exit(await stopPilotTask(await terminalDeps()));
    });

  pilot
    .command('mcp')
    .description('Serve Flex Pilot to an AI agent over MCP (stdio), for example: claude mcp add flexcrew-pilot -- flexcrew pilot mcp')
    .action(async () => {
      const { runFlexPilotMcpServer } = await import('@flexcrew/core/services/flexPilot/remote/pilotMcpServer.js');
      await runFlexPilotMcpServer();
    });
}

async function terminalDeps() {
  const { callRemotePilot } = await import('@flexcrew/core/services/flexPilot/remote/remoteClient.js');
  return {
    call: (request: Parameters<typeof callRemotePilot>[0]) => callRemotePilot(request),
    print: (line: string) => console.log(line),
    error: (line: string) => console.error(line),
  };
}
