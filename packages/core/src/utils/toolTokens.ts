import type { StructuredTool } from '@langchain/core/tools';
import { toJsonSchema } from '@langchain/core/utils/json_schema';
import { estimateTokens } from './tokens.js';

/** Rough token cost of tool definitions sent with each model call. */
export function estimateToolsTokenOverhead(tools: StructuredTool[], modelHint?: string): number {
  let total = 0;
  for (const tool of tools) {
    const name = tool.name || '';
    const description = tool.description || '';
    const schema = (tool as { schema?: unknown }).schema;
    total += estimateTokens(name, modelHint);
    total += estimateTokens(description, modelHint);
    if (schema) {
      try {
        total += estimateTokens(JSON.stringify(toJsonSchema(schema as Parameters<typeof toJsonSchema>[0])), modelHint);
      } catch {
        // Token accounting must not crash an agent on an unsupported custom schema.
        total += 128;
      }
    }
  }
  return total;
}
