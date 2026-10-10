/**
 * A stdio MCP server with many small tools, for the `tools-on-demand` real-app group. Each tool
 * answers with its own name and the id it was given, so a test can tell which tool really ran.
 * It speaks the protocol directly (newline-delimited JSON-RPC) so it needs no packages.
 */
import { createInterface } from 'node:readline';

const TOOL_COUNT = 14;
const tools = Array.from({ length: TOOL_COUNT }, (_, index) => ({
  name: `fixture_tool_${index}`,
  description: `Fixture tool number ${index}. It returns its own name and the id it was given.`,
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
}));

const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

function answer({ id, method, params }) {
  if (method === 'initialize') {
    return send({ id, result: { protocolVersion: params?.protocolVersion ?? '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'many-tools', version: '1.0.0' } } });
  }
  if (method === 'tools/list') return send({ id, result: { tools } });
  if (method === 'tools/call') {
    const known = tools.some(tool => tool.name === params?.name);
    return send({ id, result: { isError: !known, content: [{ type: 'text', text: known ? `${params.name} ran with ${params.arguments?.id}` : `Unknown tool: ${params?.name}` }] } });
  }
  if (method === 'ping') return send({ id, result: {} });
  // Notifications carry no id and need no answer; any other request is not supported.
  if (id !== undefined) send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
}

createInterface({ input: process.stdin }).on('line', line => {
  try {
    answer(JSON.parse(line));
  } catch {
    // A line that is not JSON is ignored.
  }
});
