/**
 * How an AI agent, or a terminal, is set up to use Flex Pilot: the command that starts the
 * `flexcrew pilot` that ships in the desktop app (its MCP server is `... mcp`, over stdio), as a
 * Claude Code line, as the JSON entry other MCP clients (Cursor, Claude Desktop) take, and as a
 * shell alias. Pure and free of Node imports; the host says how the command is started on this
 * computer, and Settings shows the result with Copy buttons.
 */

import { quoteFor, type QuoteShell } from '../../../utils/shellQuote.js';

/** The MCP server's name in an agent's settings, and the alias for terminals. */
export const MCP_SERVER_NAME = 'flexcrew-pilot';

/** How `flexcrew pilot` is started: a program, its arguments before the command's own, and its environment. */
export interface McpLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export interface McpSetup {
  /** The line that adds the server to Claude Code. */
  claudeCode: string;
  /** The `mcpServers` entry for other MCP clients, as JSON. */
  json: string;
  /** A shell alias for `flexcrew-pilot "task"` in a terminal; null where the shell has no such aliases. */
  alias: string | null;
}

/** A word that needs no quoting in any shell. */
const PLAIN_WORD = /^[A-Za-z0-9_\/.:=@+-]+$/;

/** The setup for a computer whose shell is `shell`. */
export function mcpSetup(launch: McpLaunch, shell: QuoteShell = 'posix'): McpSetup {
  const word = (value: string) => (PLAIN_WORD.test(value) ? value : quoteFor(shell, value));
  const program = [launch.command, ...launch.args].map(word).join(' ');
  const envFlags = Object.entries(launch.env).map(([key, value]) => `-e ${word(`${key}=${value}`)}`);
  const envPrefix = Object.entries(launch.env).map(([key, value]) => `${key}=${word(value)}`);
  return {
    claudeCode: ['claude mcp add', ...envFlags, MCP_SERVER_NAME, '--', program, 'mcp'].join(' '),
    json: JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { command: launch.command, args: [...launch.args, 'mcp'], env: launch.env } } }, null, 2),
    alias: shell === 'posix' ? `alias ${MCP_SERVER_NAME}=${quoteFor('posix', [...envPrefix, program].join(' '))}` : null,
  };
}
