import type { StructuredTool } from '@langchain/core/tools';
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
      total += estimateTokens(JSON.stringify(schema), modelHint);
    }
  }
  return total;
}