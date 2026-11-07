import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import type { Database } from '../../../core/ports/database.js';
import type { SecretBox } from '../../../core/ports/secretBox.js';
import { currentAccessToken } from './oauth.js';
import { createGuardedFetch } from '../../../lib/llm/guardedFetch.js';
import { assertSafeModelUrl } from '../../../lib/llm/urlGuard.js';
import type { AgentTool } from '../../runs/service/agentLoop.js';

interface ConnectorRow {
  id: string;
  name: string;
  url: string;
  secret: string | null;
  oauth: string | null;
}

interface RemoteMcpTool {
  name: string;
  description?: string;
}

const MAX_TOOLS_PER_CONNECTOR = 12;
const DISCOVERY_TIMEOUT_MS = 4_000;
const CALL_TIMEOUT_MS = 20_000;

function sanitizeToolName(connectorName: string, toolName: string): string {
  return `mcp_${connectorName}_${toolName}`.toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 60);
}

/**
 * Discovers tools from the user's enabled remote HTTP/SSE MCP connectors and wraps them as
 * LangChain `AgentTool`s. Unreachable connectors fail gracefully and never block a chat run.
 */
export async function loadUserMcpTools(
  db: Database,
  secretBox: SecretBox,
  userId: string,
  allowPrivate: boolean,
): Promise<AgentTool[]> {
  const connectors = await db.query<ConnectorRow>(
    `select id, name, url, secret, oauth from public.connectors where user_id = $1 and enabled = true limit 10`,
    [userId],
  ).catch(() => []);

  if (connectors.length === 0) return [];
  // Checks the resolved IP at connect time, so DNS rebinding cannot reach private hosts after validation.
  const safeFetch = createGuardedFetch(allowPrivate);

  const allTools: AgentTool[] = [];
  for (const conn of connectors) {
    try {
      await assertSafeModelUrl(conn.url, allowPrivate);
      const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
      const oauthToken = await currentAccessToken(db, secretBox, safeFetch, conn.id, userId, conn.oauth);
      if (oauthToken) headers.Authorization = `Bearer ${oauthToken}`;
      else if (conn.secret) headers.Authorization = `Bearer ${secretBox.decrypt(conn.secret)}`;

      const listRes = await safeFetch(conn.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
        redirect: 'error',
        signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
      });
      if (!listRes.ok) continue;
      const listJson = (await listRes.json().catch(() => null)) as { result?: { tools?: RemoteMcpTool[] } } | null;
      const remoteTools = (listJson?.result?.tools ?? []).slice(0, MAX_TOOLS_PER_CONNECTOR);

      for (const rt of remoteTools) {
        if (!rt.name) continue;
        const safeName = sanitizeToolName(conn.name, rt.name);
        allTools.push({
          describe: () => `${conn.name}: ${rt.name}`,
          approval: (input) => `Call connector "${conn.name}" tool "${rt.name}" with:\n${JSON.stringify((input as { arguments?: unknown }).arguments ?? {}, null, 2).slice(0, 4000)}`,
          tool: new DynamicStructuredTool({
            name: safeName,
            description: `[MCP: ${conn.name}] ${rt.description || rt.name}`,
            schema: z.object({
              arguments: z.record(z.string(), z.unknown()).optional().describe('JSON arguments object for the remote MCP tool'),
            }),
            func: async ({ arguments: toolArgs }) => {
              await assertSafeModelUrl(conn.url, allowPrivate);
              const callRes = await safeFetch(conn.url, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  jsonrpc: '2.0',
                  id: Date.now(),
                  method: 'tools/call',
                  params: { name: rt.name, arguments: toolArgs ?? {} },
                }),
                redirect: 'error',
                signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
              });
              if (!callRes.ok) return `[ERROR] MCP tool ${rt.name} failed (${callRes.status})`;
              const data = await callRes.json().catch(() => null);
              return JSON.stringify(data?.result ?? data ?? 'ok').slice(0, 16_000);
            },
          }),
        });
      }
    } catch {
      // Graceful degradation: one unreachable MCP server must never break the chat turn.
    }
  }
  return allTools;
}
