import { describe, expect, it } from 'vitest';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { wrapModelRequests } from '../../../src/llm/modelRequests.js';
import { createAgentScope, withAgentScope } from '../../../src/agent/scope.js';
import { ProviderLimiter, type LimiterWait } from '../../../src/services/llm/providerLimiter.js';

const KEY = 'openai:abc';
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve)); };

/** A chat model whose calls stay open until released, counting how many run at once. */
function slowModel() {
  const state = { running: 0, peak: 0, calls: 0, release: [] as Array<() => void>, failNext: undefined as unknown };
  const model = new FakeListChatModel({ responses: ['answer'] });
  const generate = model._generate.bind(model);
  model._generate = async (...args: Parameters<typeof generate>) => {
    state.calls += 1;
    if (state.failNext) { const error = state.failNext; state.failNext = undefined; throw error; }
    state.running += 1; state.peak = Math.max(state.peak, state.running);
    await new Promise<void>(resolve => state.release.push(resolve));
    state.running -= 1;
    return generate(...args);
  };
  wrapModelRequests(model as any, 'openai:gpt-test', KEY);
  return { model, state };
}

describe('model calls under the provider limiter', () => {
  it('two chats on one key take turns when the cap is one', async () => {
    const { model, state } = slowModel();
    const limiter = new ProviderLimiter({ maxConcurrent: 1 });
    const waits: Array<LimiterWait | null> = [];
    const a = createAgentScope({ sessionName: 'code-a', providerLimiter: limiter });
    const b = createAgentScope({ sessionName: 'code-b', providerLimiter: limiter, onProviderWait: wait => waits.push(wait) });

    const first = withAgentScope(a, () => model.invoke('hi'));
    const second = withAgentScope(b, () => model.invoke('hi'));
    await settle();
    expect(state.calls).toBe(1);
    expect(limiter.stats(KEY)).toMatchObject({ active: 1, queued: 1 });
    expect(waits).toEqual([{ reason: 'queue' }]);

    state.release.shift()!();
    await settle();
    expect(state.calls).toBe(2);
    state.release.shift()!();
    const [one, two] = await Promise.all([first, second]);
    expect(one.content).toBe('answer');
    expect(two.additional_kwargs.flexcrew_model).toBe('openai:gpt-test');
    expect(state.peak).toBe(1);
    expect(waits.at(-1)).toBeNull();
    expect(limiter.stats(KEY)).toMatchObject({ active: 0, queued: 0 });
  });

  it('retries a rate-limited call after the provider\'s pause', async () => {
    const { model, state } = slowModel();
    let now = 0;
    const sleeps: number[] = [];
    const limiter = new ProviderLimiter({ now: () => now, random: () => 0, sleep: async ms => { sleeps.push(ms); now += ms; } });
    state.failNext = Object.assign(new Error('rate limited'), { status: 429, headers: { 'retry-after': '2' } });
    const scope = createAgentScope({ sessionName: 'code-a', providerLimiter: limiter });
    const result = withAgentScope(scope, () => model.invoke('hi'));
    await settle();
    expect(sleeps).toEqual([2000]);
    state.release.shift()!();
    expect((await result).content).toBe('answer');
    expect(state.calls).toBe(2);
  });

  it('is not used outside a scope or in a scope without a limiter', async () => {
    const { model, state } = slowModel();
    const plain = model.invoke('hi');
    const scoped = withAgentScope(createAgentScope({ sessionName: 'code-a' }), () => model.invoke('hi'));
    await settle();
    // Both run at once: nothing queued them.
    expect(state.running).toBe(2);
    state.release.splice(0).forEach(release => release());
    await Promise.all([plain, scoped]);
  });

  it('a stream holds its slot until it ends', async () => {
    const model = new FakeListChatModel({ responses: ['abc'] });
    wrapModelRequests(model as any, 'openai:gpt-test', KEY);
    const limiter = new ProviderLimiter({ maxConcurrent: 1 });
    const scope = createAgentScope({ sessionName: 'code-a', providerLimiter: limiter });
    const text = await withAgentScope(scope, async () => {
      const stream = await model.stream('hi');
      expect(limiter.stats(KEY).active).toBe(1);
      let joined = '';
      for await (const chunk of stream) joined += chunk.content;
      return joined;
    });
    expect(text).toBe('abc');
    expect(limiter.stats(KEY).active).toBe(0);
  });

  it('a stream stopped early gives its slot back', async () => {
    const model = new FakeListChatModel({ responses: ['abcdef'] });
    wrapModelRequests(model as any, 'openai:gpt-test', KEY);
    const limiter = new ProviderLimiter({ maxConcurrent: 1 });
    const scope = createAgentScope({ sessionName: 'code-a', providerLimiter: limiter });
    await withAgentScope(scope, async () => {
      const stream = await model.stream('hi');
      for await (const _chunk of stream) break;
    });
    await settle();
    expect(limiter.stats(KEY).active).toBe(0);
  });
});

describe('model calls and budgets', () => {
  it('waits at the budget gate before calling the model and reports what the call used', async () => {
    const model = new FakeListChatModel({ responses: ['four words of text'] });
    let calls = 0;
    const generate = model._generate.bind(model);
    model._generate = async (...args: Parameters<typeof generate>) => { calls += 1; return generate(...args); };
    wrapModelRequests(model as any, 'openai:gpt-test', KEY);

    let open!: () => void;
    const held = new Promise<void>(resolve => { open = resolve; });
    const used: Array<{ inputTokens: number; outputTokens: number; usd: number; model: string }> = [];
    const scope = createAgentScope({ sessionName: 'code-a', beforeModelCall: () => held, onModelUsage: usage => used.push(usage) });

    const result = withAgentScope(scope, () => model.invoke('a question for the model'));
    await settle();
    expect(calls).toBe(0);
    open();
    await result;
    expect(calls).toBe(1);
    expect(used).toHaveLength(1);
    expect(used[0]!.model).toBe('openai:gpt-test');
    expect(used[0]!.inputTokens).toBeGreaterThan(0);
    expect(used[0]!.outputTokens).toBeGreaterThan(0);
    expect(used[0]!.usd).toBeGreaterThan(0);
  });

  it('does not call the model when the gate refuses (Stop while paused)', async () => {
    const model = new FakeListChatModel({ responses: ['x'] });
    let calls = 0;
    const generate = model._generate.bind(model);
    model._generate = async (...args: Parameters<typeof generate>) => { calls += 1; return generate(...args); };
    wrapModelRequests(model as any, 'openai:gpt-test', KEY);
    const scope = createAgentScope({ sessionName: 'code-a', beforeModelCall: async () => { throw new Error('Interrupted'); } });
    await expect(withAgentScope(scope, () => model.invoke('hi'))).rejects.toThrow('Interrupted');
    await expect(withAgentScope(scope, async () => { for await (const _c of await model.stream('hi')) { /* never */ } })).rejects.toThrow('Interrupted');
    expect(calls).toBe(0);
  });

  it('reports usage of a streamed reply once, and a failing listener does not break the call', async () => {
    const model = new FakeListChatModel({ responses: ['streamed reply'] });
    wrapModelRequests(model as any, 'openai:gpt-test', KEY);
    let reports = 0;
    const scope = createAgentScope({ sessionName: 'code-a', onModelUsage: () => { reports += 1; throw new Error('listener broke'); } });
    const text = await withAgentScope(scope, async () => {
      let joined = '';
      for await (const chunk of await model.stream('hi')) joined += chunk.content;
      return joined;
    });
    expect(text).toBe('streamed reply');
    expect(reports).toBe(1);
  });
});
