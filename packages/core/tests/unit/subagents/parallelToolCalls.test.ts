/**
 * The fan-out rests on one property of the agent graph: tool calls that arrive in ONE model
 * message run at the same time. This proves it with the same graph constructor the app uses, so
 * an upgrade that made tool calls sequential would fail here instead of silently slowing every
 * multi-subagent turn.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { RunnableLambda } from '@langchain/core/runnables';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { createReactAgent } from '@langchain/langgraph/prebuilt';

describe('tool calls in one model message', () => {
  it('run at the same time', async () => {
    let running = 0;
    let mostAtOnce = 0;
    let bothStarted!: () => void;
    const meet = new Promise<void>((resolve) => { bothStarted = resolve; });

    const worker = new DynamicStructuredTool({
      name: 'worker',
      description: 'test worker',
      schema: z.object({ part: z.string() }),
      func: async ({ part }) => {
        running++;
        mostAtOnce = Math.max(mostAtOnce, running);
        if (running === 2) bothStarted();
        // Each call finishes only once the other has started; sequential calls would time out.
        await Promise.race([meet, new Promise((_, reject) => setTimeout(() => reject(new Error('calls ran one after another')), 2000))]);
        running--;
        return `done ${part}`;
      },
    });

    let modelCalls = 0;
    const model = RunnableLambda.from((_messages: BaseMessage[]) => {
      modelCalls++;
      return modelCalls === 1
        ? new AIMessage({
            content: '',
            tool_calls: [
              { id: 'call-1', name: 'worker', args: { part: 'backend' } },
              { id: 'call-2', name: 'worker', args: { part: 'web' } },
            ],
          })
        : new AIMessage('combined');
    });

    const graph = createReactAgent({ llm: async () => model as any, tools: [worker] });
    const result = await graph.invoke({ messages: [new HumanMessage('review both')] });

    expect(mostAtOnce).toBe(2);
    const toolResults = result.messages.filter((message: BaseMessage) => message.getType() === 'tool').map((message: BaseMessage) => message.content);
    expect(toolResults).toEqual(['done backend', 'done web']);
  });
});
