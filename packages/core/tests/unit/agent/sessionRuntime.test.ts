import { describe, expect, it } from 'vitest';
import { FakeListChatModel } from '@langchain/core/utils/testing';
import { SessionRuntimeRegistry } from '../../../src/agent/sessionRuntime.js';
import { abortScopeRun, beginScopeRun, withAgentScope } from '../../../src/agent/scope.js';
import { wrapModelRequests } from '../../../src/llm/modelRequests.js';
import { ZERO_USAGE, addUsage, type UsageLimits, type UsageTotals } from '../../../src/services/budget/usageBudget.js';

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(resolve => setImmediate(resolve)); };

function host(limits: UsageLimits = {}) {
  const state = { limits, day: ZERO_USAGE as UsageTotals, changes: [] as string[], paused: [] as string[] };
  const registry = new SessionRuntimeRegistry({
    dayUsage: { today: () => state.day, add: used => (state.day = addUsage(state.day, used)) },
    limits: () => state.limits,
    onChange: name => state.changes.push(name),
    onPaused: name => state.paused.push(name),
  });
  return { registry, state };
}

function model() {
  const instance = new FakeListChatModel({ responses: ['a short answer'] });
  let calls = 0;
  const generate = instance._generate.bind(instance);
  instance._generate = async (...args: Parameters<typeof generate>) => { calls += 1; return generate(...args); };
  wrapModelRequests(instance as any, 'openai:gpt-test', 'openai:key');
  return { instance, calls: () => calls };
}

describe('SessionRuntimeRegistry', () => {
  it('gives each chat its own scope and keeps it across lookups', () => {
    const { registry } = host();
    const a = registry.for('code-a');
    const b = registry.for('code-b');
    expect(registry.for('code-a')).toBe(a);
    expect(a.scope).not.toBe(b.scope);
    expect(a.scope.sessionName).toBe('code-a');
    expect(a.scope.providerLimiter).toBe(registry.limiter);
    expect(b.scope.providerLimiter).toBe(registry.limiter);
    registry.forget('code-a');
    expect(registry.get('code-a')).toBeUndefined();
    expect(registry.for('code-a')).not.toBe(a);
  });

  it('counts usage per chat and adds every chat to the day', async () => {
    const { registry, state } = host();
    const { instance } = model();
    const a = registry.for('code-a');
    const b = registry.for('code-b');
    await withAgentScope(a.scope, () => instance.invoke('first question'));
    await withAgentScope(a.scope, () => instance.invoke('second question'));
    await withAgentScope(b.scope, () => instance.invoke('another chat'));
    expect(a.usage.tokens).toBeGreaterThan(b.usage.tokens);
    expect(b.usage.tokens).toBeGreaterThan(0);
    expect(state.day.tokens).toBe(a.usage.tokens + b.usage.tokens);
    expect(state.day.usd).toBeCloseTo(a.usage.usd + b.usage.usd, 10);
    expect(state.changes).toContain('code-a');
    expect(state.changes).toContain('code-b');
  });

  it('pauses only the chat that reached its limit, before its next model call', async () => {
    const { registry, state } = host({ sessionTokens: 1 });
    const { instance, calls } = model();
    const a = registry.for('code-a');
    const b = registry.for('code-b');
    // The first call is within the limit (nothing used yet) and takes the chat past it.
    await withAgentScope(a.scope, () => instance.invoke('hello'));
    expect(calls()).toBe(1);

    let finished = false;
    const held = withAgentScope(a.scope, () => instance.invoke('next step')).then(() => { finished = true; });
    await settle();
    expect(finished).toBe(false);
    expect(calls()).toBe(1);
    expect(state.paused).toEqual(['code-a']);
    expect(registry.paused().map(p => p.sessionName)).toEqual(['code-a']);

    // The other chat has used nothing and is not affected.
    await withAgentScope(b.scope, () => instance.invoke('other chat'));
    expect(calls()).toBe(2);

    a.gate.resume();
    await held;
    expect(finished).toBe(true);
    // A chat counts as paused only while it is actually being held.
    expect(registry.paused()).toEqual([]);
  });

  it('a daily limit pauses every chat and raising it lets them all continue', async () => {
    const { registry, state } = host({ dayTokens: 1 });
    const { instance, calls } = model();
    const a = registry.for('code-a');
    const b = registry.for('code-b');
    await withAgentScope(a.scope, () => instance.invoke('hello'));
    const heldA = withAgentScope(a.scope, () => instance.invoke('a'));
    const heldB = withAgentScope(b.scope, () => instance.invoke('b'));
    await settle();
    expect(calls()).toBe(1);
    expect(registry.paused().map(p => [p.sessionName, p.breach.key])).toEqual([['code-a', 'dayTokens'], ['code-b', 'dayTokens']]);

    state.limits = { dayTokens: 10_000_000 };
    registry.recheckAll();
    await Promise.all([heldA, heldB]);
    expect(calls()).toBe(3);
    expect(registry.paused()).toEqual([]);
  });

  it('Stop ends a paused chat\'s wait without calling the model, and leaves the other running', async () => {
    const { registry } = host({ sessionTokens: 1 });
    const { instance, calls } = model();
    const a = registry.for('code-a');
    const b = registry.for('code-b');
    await withAgentScope(a.scope, () => instance.invoke('hello'));
    beginScopeRun(a.scope);
    const signalB = beginScopeRun(b.scope);
    const held = withAgentScope(a.scope, () => instance.invoke('next')).catch(error => error.message);
    await settle();
    abortScopeRun(a.scope);
    expect(await held).toBe('Interrupted');
    expect(calls()).toBe(1);
    expect(signalB.aborted).toBe(false);
    await withAgentScope(b.scope, () => instance.invoke('still fine'));
    expect(calls()).toBe(2);
  });

  it('reports a chat waiting for the provider and when it stops waiting', async () => {
    const { registry, state } = host();
    const a = registry.for('code-a');
    a.scope.onProviderWait!({ reason: 'rate-limit', until: 5 });
    expect(a.providerWait).toEqual({ reason: 'rate-limit', until: 5 });
    a.scope.onProviderWait!(null);
    expect(a.providerWait).toBeNull();
    expect(state.changes).toEqual(['code-a', 'code-a']);
  });

  it('continues a chat from what it had used before a restart, and forgets it when the chat is deleted', async () => {
    const saved = new Map<string, UsageTotals>([['code-a', { tokens: 900, usd: 0.5 }]]);
    const sessionUsage = {
      get: (name: string) => saved.get(name) ?? ZERO_USAGE,
      set: (name: string, usage: UsageTotals) => void saved.set(name, usage),
      forget: (name: string) => void saved.delete(name),
    };
    const registry = new SessionRuntimeRegistry({ dayUsage: { today: () => ZERO_USAGE, add: used => used }, limits: () => ({}), sessionUsage });

    const a = registry.for('code-a');
    expect(a.usage).toEqual({ tokens: 900, usd: 0.5 });
    expect(registry.for('code-b').usage).toEqual(ZERO_USAGE);

    // Each model call is written through, so a crash loses nothing.
    a.scope.onModelUsage?.({ model: 'm', inputTokens: 60, outputTokens: 40, usd: 0.25 });
    expect(saved.get('code-a')).toEqual({ tokens: 1000, usd: 0.75 });

    registry.forget('code-a');
    expect(saved.has('code-a')).toBe(false);
  });

  it('holds a chat that was already over its limit before the restart', async () => {
    const sessionUsage = { get: () => ({ tokens: 5000, usd: 0 }), set: () => {}, forget: () => {} };
    const registry = new SessionRuntimeRegistry({ dayUsage: { today: () => ZERO_USAGE, add: used => used }, limits: () => ({ sessionTokens: 1000 }), sessionUsage });
    const runtime = registry.for('code-a');
    let passed = false;
    void runtime.gate.beforeModelCall().then(() => { passed = true; });
    await settle();
    expect(passed).toBe(false);
    expect(runtime.gate.paused?.key).toBe('sessionTokens');
  });
});

