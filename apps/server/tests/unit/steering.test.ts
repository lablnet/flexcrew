import { describe, expect, it } from 'vitest';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { runAgentLoop } from '../../src/apps/runs/service/agentLoop.js';
import { SteeringService } from '../../src/apps/runs/service/steering.js';

describe('SteeringService', () => {
  it('returns taken messages oldest first', async () => {
    const db = { query: async () => [{ text: 'second', created_at: new Date(2000) }, { text: 'first', created_at: new Date(1000) }] } as never;
    expect(await new SteeringService(db).take('u', 'r')).toEqual(['first', 'second']);
  });
  it('says no when the run is not running', async () => {
    expect(await new SteeringService({ query: async () => [] } as never).add('u', 'r', 'hi')).toBe(false);
  });
});

describe('runAgentLoop steering', () => {
  it('shows added messages to the model before its next call', async () => {
    const seen: string[][] = [];
    const model = new FakeListChatModel({ responses: ['done'] });
    const original = model.stream.bind(model);
    model.stream = (async (input: unknown, ...rest: unknown[]) => { seen.push((input as Array<{ content: string }>).map((m) => String(m.content))); return original(input as never, ...(rest as [])); }) as never;
    let delivered = false;
    await runAgentLoop({
      model, tools: [],
      system: 'sys', history: [], signal: new AbortController().signal, maxSteps: 3,
      hooks: { onDelta() {}, onInterimText() {}, onToolStart() {}, onToolEnd() {}, takeSteering: async () => (delivered ? [] : ((delivered = true), ['also check the tests'])) },
    });
    expect(seen[0]).toContain('also check the tests');
  });
});
