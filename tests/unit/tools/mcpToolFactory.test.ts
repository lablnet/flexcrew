import { describe, it, expect } from 'vitest';
import { sanitizeMcpToolName } from '../../../src/tools/mcp/mcpToolFactory.js';
import { jsonSchemaToZod } from '../../../src/tools/mcp/jsonSchemaToZod.js';

describe('mcp tool helpers', () => {
  it('sanitizes tool names for LangChain', () => {
    expect(sanitizeMcpToolName('Notion', 'search-pages')).toBe('mcp_notion_search_pages');
    expect(sanitizeMcpToolName('my server', 'tool.name')).toBe('mcp_my_server_tool_name');
  });

  it('converts basic JSON schema to zod', () => {
    const schema = jsonSchemaToZod({
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
        limit: { type: 'integer' },
      },
      required: ['query'],
    });

    expect(schema.safeParse({ query: 'hello', limit: 3 }).success).toBe(true);
    expect(schema.safeParse({ limit: 3 }).success).toBe(false);
  });
});