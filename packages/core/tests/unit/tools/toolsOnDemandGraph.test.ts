/**
 * Tools on demand, through the same graph constructor the app uses: with many connector tools the
 * model is shown only the built-in tools and `load_tools`; after it loads one, the next request
 * of the same turn carries that tool and it runs through the usual wrapped call.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { RunnableLambda } from '@langchain/core/runnables';
import { DynamicStructuredTool } from '@langchain/core/tools';
import '../../../src/tools/registry.js';
import { createAgentGraph } from '../../../src/agent/graph/builder.js';
import { DEFERRED_TOOL_LIMITS } from '../../../src/services/tools/deferredTools.js';

function connectorTools(count: number, ran: string[]) {
  return Array.from({ length: count }, (_, index) => new DynamicStructuredTool({
    name: `mcp__crm__tool_${index}`,
    description: `Connector tool number ${index}. With a long explanation.`,
    schema: z.object({ id: z.string() }),
    func: async ({ id }) => { ran.push(`tool_${index}:${id}`); return `result ${index}`; },
  }));
}

function agentWith(mcpTools: DynamicStructuredTool[], script: Array<(shown: string[]) => AIMessage>, config: Record<string, unknown> = {}) {
  const requests: string[][] = [];
  let overhead = 0;
  const llm = {
    bindTools: (tools: Array<{ name: string }>) => {
      const shown = tools.map((tool) => tool.name);
      return RunnableLambda.from((_messages: BaseMessage[]) => { requests.push(shown); return script.shift()!(shown); });
    },
  };
  const agent = {
    llm,
    config: { model: 'openai:test', sessionName: 'code-1', ...config },
    role: 'coding',
    agentMode: 'build',
    sessionName: 'code-1',
    mcpTools,
    extraTools: [],
    workspace: { root: '/tmp/none', resolve: (value: string) => value },
    hookManager: { triggerPreTool: () => undefined, triggerPostTool: () => undefined },
    editSnapshots: { capture: () => undefined },
    context: { setToolsTokenOverhead: (value: number) => { overhead = value; }, state: { messages: [] } },
  } as any;
  return { agent, requests, overhead: () => overhead };
}

const call = (name: string, args: Record<string, unknown>) => new AIMessage({ content: '', tool_calls: [{ id: `call-${name}`, name, args }] });

describe('tools on demand in the agent graph', () => {
  it('shows connector tools by name only until the model loads one, then runs it', async () => {
    const ran: string[] = [];
    const tools = connectorTools(DEFERRED_TOOL_LIMITS.minTools, ran);
    const prompts: string[] = [];
    const { agent, requests, overhead } = agentWith(tools, [
      () => call('load_tools', { names: ['mcp__crm__tool_3'] }),
      () => call('mcp__crm__tool_3', { id: '42' }),
      () => new AIMessage('done'),
    ]);
    const before = (() => { createAgentGraph(agent, 'SYSTEM'); return overhead(); })();
    const graph = createAgentGraph(agent, 'SYSTEM');
    const result = await graph.invoke({ messages: [new HumanMessage('look up 42')] });
    prompts.push(...result.messages.map((message: BaseMessage) => String(message.content)));

    // First request: no connector schema, but the loader is there.
    expect(requests[0].filter((name) => name.startsWith('mcp__crm__'))).toEqual([]);
    expect(requests[0]).toContain('load_tools');
    expect(requests[0]).toContain('read_file');
    // After loading: exactly the loaded tool was added, in the same turn.
    expect(requests[1].filter((name) => name.startsWith('mcp__crm__'))).toEqual(['mcp__crm__tool_3']);
    expect(ran).toEqual(['tool_3:42']);
    expect(prompts.some((text) => text.includes('[OK] Loaded: mcp__crm__tool_3'))).toBe(true);
    // The context estimate grew by the loaded tool only.
    expect(overhead()).toBeGreaterThan(before);
  });

  it('shows every tool when there are few, or when the setting is off', async () => {
    const few = agentWith(connectorTools(3, []), [() => new AIMessage('hi')]);
    await createAgentGraph(few.agent, 'SYSTEM').invoke({ messages: [new HumanMessage('hi')] });
    expect(few.requests[0].filter((name) => name.startsWith('mcp__crm__'))).toHaveLength(3);
    expect(few.requests[0]).not.toContain('load_tools');

    const off = agentWith(connectorTools(DEFERRED_TOOL_LIMITS.minTools, []), [() => new AIMessage('hi')], { toolsOnDemand: false });
    await createAgentGraph(off.agent, 'SYSTEM').invoke({ messages: [new HumanMessage('hi')] });
    expect(off.requests[0].filter((name) => name.startsWith('mcp__crm__'))).toHaveLength(DEFERRED_TOOL_LIMITS.minTools);
    expect(off.requests[0]).not.toContain('load_tools');
  });

  it('keeps a tool loaded for the next turn of the same agent', async () => {
    const { agent, requests } = agentWith(connectorTools(DEFERRED_TOOL_LIMITS.minTools, []), [
      () => call('load_tools', { names: ['mcp__crm__tool_1'] }),
      () => new AIMessage('loaded'),
      () => new AIMessage('second turn'),
    ]);
    await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage('load it')] });
    await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage('again')] });
    expect(requests.at(-1)!.filter((name) => name.startsWith('mcp__crm__'))).toEqual(['mcp__crm__tool_1']);
  });

  it('defers built-in tools too on a small context window, keeping the essential ones', async () => {
    const { ESSENTIAL_TOOL_NAMES } = await import('../../../src/services/tools/deferredTools.js');
    const { agent, requests } = agentWith([], [
      () => call('load_tools', { names: ['git_log'] }),
      () => new AIMessage('loaded'),
    ], { contextWindow: 32_768 });
    await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage('show history')] });

    // Essentials and the loader are shown in full; everything else waits to be loaded.
    for (const name of ['read_file', 'run_shell', 'edit_file']) expect(requests[0]).toContain(name);
    expect(requests[0]).toContain('load_tools');
    expect(requests[0]).not.toContain('git_log');
    expect(requests[0].filter((name) => name !== 'load_tools' && !ESSENTIAL_TOOL_NAMES.has(name))).toEqual([]);
    // Loading brings one tool into the next request of the same turn.
    expect(requests[1]).toContain('git_log');
  });

  it('shows every built-in tool on a large context window', async () => {
    const { agent, requests } = agentWith([], [() => new AIMessage('hi')], { contextWindow: 1_000_000 });
    await createAgentGraph(agent, 'SYSTEM').invoke({ messages: [new HumanMessage('hi')] });
    expect(requests[0]).toContain('git_log');
    expect(requests[0]).not.toContain('load_tools');
  });
});
