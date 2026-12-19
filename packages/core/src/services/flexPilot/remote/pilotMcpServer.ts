/**
 * Flex Pilot as an MCP server for AI agents on this computer (`flexcrew pilot mcp`, over stdio).
 * It holds no run itself: every tool call becomes one request over the local connection to the
 * running FlexCrew app, which checks it like any other (never Take over; questions are answered
 * by the user in the bar).
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { FLEX_PILOT_MCP_INSTRUCTIONS, FLEX_PILOT_RUN_TOOL, FLEX_PILOT_STATUS_TOOL, FLEX_PILOT_STOP_TOOL_MCP } from '../../../prompts/flexPilot/mcpTools.js';
import { EXTERNAL_PILOT_MODES } from '../session/externalRequest.js';
import { callRemotePilot } from './remoteClient.js';
import type { RemoteRequest } from './remoteProtocol.js';

export type RemoteCall = (request: RemoteRequest) => Promise<unknown>;

const DEFAULT_WAIT_SECONDS = 120;
const MAX_WAIT_SECONDS = 600;

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

/** A tool's answer: the value as JSON, or the error as text marked as an error. */
async function answer(work: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await work()) }] };
  } catch (error) {
    return { content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true };
  }
}

/** The server with its three tools; `call` reaches the app (replaced in tests). */
export function createFlexPilotMcpServer(call: RemoteCall = (request) => callRemotePilot(request), version = '0.1.0'): McpServer {
  const server = new McpServer({ name: 'flexcrew-flex-pilot', version }, { instructions: FLEX_PILOT_MCP_INSTRUCTIONS });

  server.registerTool(
    FLEX_PILOT_RUN_TOOL.name,
    {
      description: FLEX_PILOT_RUN_TOOL.description,
      inputSchema: {
        task: z.string().min(1).max(4000).describe(FLEX_PILOT_RUN_TOOL.task),
        mode: z.enum(EXTERNAL_PILOT_MODES).optional().describe(FLEX_PILOT_RUN_TOOL.mode),
        app: z.string().max(200).optional().describe(FLEX_PILOT_RUN_TOOL.app),
        wait_seconds: z.number().int().min(0).max(MAX_WAIT_SECONDS).optional().describe(FLEX_PILOT_RUN_TOOL.waitSeconds),
      },
    },
    ({ task, mode, app, wait_seconds }) =>
      answer(async () => {
        const started = (await call({ op: 'run', task, mode: mode ?? 'background', app: app ?? null })) as { started: boolean; id?: string; reason?: string };
        if (!started.started || !started.id) throw new Error(started.reason ?? 'Flex Pilot did not start');
        const seconds = wait_seconds ?? DEFAULT_WAIT_SECONDS;
        if (seconds === 0) return { state: 'running', id: started.id };
        return call({ op: 'wait', id: started.id, timeoutMs: seconds * 1000 });
      }),
  );

  server.registerTool(
    FLEX_PILOT_STATUS_TOOL.name,
    { description: FLEX_PILOT_STATUS_TOOL.description, inputSchema: { id: z.string().max(128).optional().describe(FLEX_PILOT_STATUS_TOOL.id) } },
    ({ id }) => answer(() => call({ op: 'status', id: id ?? null })),
  );

  server.registerTool(
    FLEX_PILOT_STOP_TOOL_MCP.name,
    { description: FLEX_PILOT_STOP_TOOL_MCP.description },
    () => answer(() => call({ op: 'stop' })),
  );

  return server;
}

/** Serve over stdio until the client goes away. */
export async function runFlexPilotMcpServer(version?: string): Promise<void> {
  const server = createFlexPilotMcpServer(undefined, version);
  await server.connect(new StdioServerTransport());
}
