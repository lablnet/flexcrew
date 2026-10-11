import { DEFAULT_MAX_TURNS } from '../../types/core.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema, type ContentBlock, type Tool } from '@modelcontextprotocol/sdk/types.js';
import { toJsonSchema } from '@langchain/core/utils/json_schema';
import { getAgentTools, wrapAgentTool } from '../../agent/graph/builder.js';
import type { AgentRuntime } from '../../types/agent_runtime.js';
import { normalizeToolResult } from '../../utils/toolResult.js';
import { withToolCancellation } from '../agent/interrupt.js';

const RECURSIVE_TOOLS = new Set(['spawn_subagent', 'message_subagent', 'delegate_to_coding', 'delegate_to_cowork', 'delegate_to_server']);
const WORKSPACE_FREE_CHAT_TOOLS = new Set(['web_search', 'read_url', 'system_info', 'ask_multiple_choice']);
const MAX_REQUEST_BYTES = 1024 * 1024;

function resultContent(result: unknown): ContentBlock[] {
  const text = normalizeToolResult(result).slice(0, 150_000);
  const content: ContentBlock[] = text ? [{ type: 'text', text }] : [];
  const blocks = Array.isArray(result) ? result : (result as { content?: unknown } | null)?.content;
  if (Array.isArray(blocks)) {
    for (const block of blocks) {
      if (block?.type !== 'image_url') continue;
      const url = typeof block.image_url === 'string' ? block.image_url : block.image_url?.url;
      if (typeof url !== 'string' || url.length > 8 * 1024 * 1024) continue;
      const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(url);
      if (match) content.push({ type: 'image', mimeType: match[1], data: match[2] });
      if (content.length >= 5) break;
    }
  }
  return content.length ? content : [{ type: 'text', text: '' }];
}

/** Expose a single desktop turn's tool set on a revocable loopback endpoint. */
export async function openTurnToolServer(agent: AgentRuntime, onCancel: () => void, workspaceFreeChat: boolean) {
  const controller = new AbortController();
  const path = '/mcp/' + randomBytes(32).toString('hex');
  const entries = new Map<string, { definition: Tool; tool: ReturnType<typeof wrapAgentTool> }>();
  for (const tool of getAgentTools(agent)) {
    if (RECURSIVE_TOOLS.has(tool.name) || entries.has(tool.name)) continue;
    if (workspaceFreeChat && !WORKSPACE_FREE_CHAT_TOOLS.has(tool.name)) continue;
    if (agent.agentMode !== 'finance' && tool.name.startsWith('finance_')) continue;
    if (agent.agentMode !== 'diagram' && ['read_diagram', 'update_diagram', 'validate_mermaid', 'export_diagram'].includes(tool.name)) continue;
    const schema = toJsonSchema(tool.schema);
    if (!('type' in schema) || schema.type !== 'object') continue;
    const inputSchema = { ...schema, type: 'object' as const } as Tool['inputSchema'];
    entries.set(tool.name, { definition: { name: tool.name, description: tool.description, inputSchema }, tool: wrapAgentTool(agent, tool) });
  }

  const mcp = new Server({ name: 'flexcrew', version: '1.0.0' }, { capabilities: { tools: {} } });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: randomUUID, enableJsonResponse: true });
  const failure = (text: string) => ({ isError: true, content: [{ type: 'text' as const, text }] });
  let active: Promise<unknown> | undefined;
  let calls = 0;
  const maxCalls = agent.agentMode === 'datahub' ? Math.max(agent.config.maxTurns ?? DEFAULT_MAX_TURNS, 50) : agent.config.maxTurns ?? DEFAULT_MAX_TURNS;
  mcp.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [...entries.values()].map(entry => entry.definition) }));
  mcp.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
    const entry = entries.get(params.name);
    if (!entry) return failure('Tool is unavailable in this FlexCrew mode.');
    if (controller.signal.aborted || extra.signal.aborted) return failure('Turn ended.');
    if (active) return failure('Call one FlexCrew tool at a time.');
    if (calls >= maxCalls) return failure('This turn reached its FlexCrew tool call limit.');
    calls++;
    const signal = AbortSignal.any([controller.signal, extra.signal]);
    const cancel = () => onCancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      active = withToolCancellation(signal, () => entry.tool.invoke(params.arguments ?? {}, { signal }));
      const result = await active;
      signal.throwIfAborted();
      return { content: resultContent(result) };
    } catch (error) {
      return failure(signal.aborted ? 'Tool call interrupted.' : error instanceof Error ? error.message : 'Tool call failed.');
    } finally {
      signal.removeEventListener('abort', cancel);
      active = undefined;
    }
  });

  await mcp.connect(transport);
  let host = '';
  const http = createServer(async (req, res) => {
    if (controller.signal.aborted || req.url !== path || req.headers.host !== host || req.headers.origin) {
      res.writeHead(404).end();
      return;
    }
    try {
      if (req.method === 'POST') {
        let length = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          length += chunk.length;
          if (length > MAX_REQUEST_BYTES) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
        if (controller.signal.aborted) { res.writeHead(410).end(); return; }
        await transport.handleRequest(req, res, JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } else {
        await transport.handleRequest(req, res);
      }
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });
  try {
    await new Promise<void>((resolve, reject) => {
      http.once('error', reject);
      http.listen(0, '127.0.0.1', () => {
        http.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    await mcp.close();
    throw error;
  }
  const address = http.address() as import('node:net').AddressInfo;
  host = '127.0.0.1:' + address.port;

  return {
    url: 'http://' + host + path,
    async close() {
      controller.abort();
      const closed = new Promise<void>(resolve => http.close(() => resolve()));
      http.closeAllConnections();
      await Promise.allSettled([mcp.close(), closed, active]);
    },
  };
}
