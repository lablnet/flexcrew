/**
 * `flexcrew pilot`, shipped inside the desktop app: give Flex Pilot a task from a terminal, check
 * or stop it, or serve it to an AI agent over MCP (`mcp`). Started by the app's own Electron binary
 * with `ELECTRON_RUN_AS_NODE=1`, so it needs nothing else installed. It never loads Electron or the
 * app: everything goes to the running app over Flex Pilot's local connection.
 */

import { parsePilotArgs, PILOT_USAGE } from '@flexcrew/core/services/flexPilot/remote/pilotArgs.js';
import { EXIT, runPilotTask, showPilotStatus, stopPilotTask } from '@flexcrew/core/services/flexPilot/remote/pilotCommand.js';
import { callRemotePilot } from '@flexcrew/core/services/flexPilot/remote/remoteClient.js';
import { runFlexPilotMcpServer } from '@flexcrew/core/services/flexPilot/remote/pilotMcpServer.js';

const terminal = {
  call: (request: Parameters<typeof callRemotePilot>[0]) => callRemotePilot(request),
  print: (line: string) => console.log(line),
  error: (line: string) => console.error(line),
};

async function main(): Promise<number | null> {
  const invocation = parsePilotArgs(process.argv.slice(2));
  switch (invocation.kind) {
    case 'help':
      console.log(PILOT_USAGE);
      return EXIT.done;
    case 'error':
      console.error(`${invocation.message}\n\n${PILOT_USAGE}`);
      return EXIT.notDone;
    case 'mcp':
      // Serves until the agent closes stdin; nothing else may be written to stdout.
      await runFlexPilotMcpServer();
      return null;
    case 'status':
      return showPilotStatus(invocation.id, invocation.json, terminal);
    case 'stop':
      return stopPilotTask(terminal);
    case 'run': {
      const interrupted = new AbortController();
      process.once('SIGINT', () => interrupted.abort());
      return runPilotTask(invocation, { ...terminal, signal: interrupted.signal });
    }
    default:
      return EXIT.notDone;
  }
}

main().then(
  (code) => {
    if (code !== null) process.exit(code);
  },
  (error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(EXIT.notDone);
  },
);
