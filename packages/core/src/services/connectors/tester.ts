import { McpConnection } from '../mcp/client.js';
import type { MCPServerConfig } from '../../types/mcp.js';
import type { ConnectorTestResult } from '../../types/connectors.js';

export async function testConnectorConnection(
  name: string,
  config: MCPServerConfig,
  timeoutMs = 10000,
  projectRoot?: string
): Promise<ConnectorTestResult> {
  const connection = new McpConnection(name || 'test-connector', config, projectRoot);
  let timer: NodeJS.Timeout | undefined;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Connection timed out after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
    });

    await Promise.race([connection.connect(), timeoutPromise]);

    const tools = connection.getTools();
    const toolNames = tools.map((t) => t.name);

    return {
      ok: true,
      toolCount: tools.length,
      toolNames,
    };
  } catch (error: any) {
    return {
      ok: false,
      toolCount: 0,
      toolNames: [],
      error: error?.message || String(error),
    };
  } finally {
    if (timer) clearTimeout(timer);
    try {
      await connection.disconnect();
    } catch {
      // Ignore disconnect cleanup errors
    }
  }
}
