/**
 * How an AI agent is set up to use Flex Pilot over MCP: the command that starts the MCP server
 * (`flexcrew pilot mcp`, over stdio) as a Claude Code line and as the JSON entry other MCP clients
 * (Cursor, Claude Desktop) take. Pure and free of Node imports; the host says how the command is
 * started on this computer, and Settings shows the result with Copy buttons.
 */

import { quoteFor, type QuoteShell } from '../../../utils/shellQuote.js';

/** The MCP server's name in an agent's settings. */
export const MCP_SERVER_NAME = 'flexcrew-pilot';

/** How the MCP server is started: a program and its arguments. */
export interface McpLaunch {
  command: string;
  args: string[];
}

export interface McpSetup {
  /** The line that adds the server to Claude Code. */
  claudeCode: string;
  /** The `mcpServers` entry for other MCP clients, as JSON. */
  json: string;
}

/** A word that needs no quoting in any shell. */
const PLAIN_WORD = /^[A-Za-z0-9_\/.:=@+-]+$/;

/** The setup for an agent that starts the server with `launch`, its line written for `shell`. */
export function mcpSetup(launch: McpLaunch, shell: QuoteShell = 'posix'): McpSetup {
  const words = [launch.command, ...launch.args].map((word) => (PLAIN_WORD.test(word) ? word : quoteFor(shell, word))).join(' ');
  return {
    claudeCode: `claude mcp add ${MCP_SERVER_NAME} -- ${words}`,
    json: JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { command: launch.command, args: launch.args } } }, null, 2),
  };
}
