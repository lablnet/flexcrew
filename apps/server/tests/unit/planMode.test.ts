import { describe, expect, it } from 'vitest';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { planModeTools } from '../../src/apps/runs/service/planMode.js';
import type { AgentTool } from '../../src/apps/runs/service/agentLoop.js';

const make = (name: string, mutating: boolean): AgentTool => ({
  describe: () => name,
  tool: tool(async () => 'ok', { name, description: name, schema: z.object({}) }),
  ...(mutating ? { approval: () => name } : {}),
});

describe('planModeTools', () => {
  it('drops every tool that needs approval and keeps the rest', () => {
    const kept = planModeTools([make('read_file', false), make('write_file', true), make('run_command', true), make('web_search', false)]);
    expect(kept.map((t) => t.tool.name)).toEqual(['read_file', 'web_search']);
  });
});
