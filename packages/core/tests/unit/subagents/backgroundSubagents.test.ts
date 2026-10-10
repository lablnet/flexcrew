import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface StubAgent {
  config: Record<string, unknown>;
  onToolStart?: unknown;
  onToolEnd?: unknown;
  invoke: ReturnType<typeof vi.fn>;
  getLastAiContent: () => string;
  context: { state: { messages: Array<{ getType: () => string; content: string }> } };
  attachFileContent: ReturnType<typeof vi.fn>;
}

/** Each created subagent waits on a gate per message, so a test decides when each one finishes. */
const created: Array<{ agent: StubAgent; finish: (report: string) => void; fail: (error: Error) => void; signals: Array<AbortSignal | undefined>; toolSignals: Array<AbortSignal | undefined> }> = [];

vi.mock('../../../src/agent/factory.js', () => ({
  createSubagent: vi.fn((_config: unknown, role: string) => {
    let report = `report from ${role}`;
    let gate!: { resolve: () => void; reject: (error: Error) => void };
    const signals: Array<AbortSignal | undefined> = [];
    const toolSignals: Array<AbortSignal | undefined> = [];
    const agent: StubAgent = {
      config: {},
      invoke: vi.fn((_prompt: string, _a: unknown, _rounds: number, run: { signal?: AbortSignal }) => {
        signals.push(run.signal);
        // What a tool called by this specialist would read as its stop signal.
        toolSignals.push(currentToolSignal());
        return new Promise<void>((resolve, reject) => {
          gate = { resolve, reject };
          run.signal?.addEventListener('abort', () => reject(new Error('Interrupted')));
        });
      }),
      getLastAiContent: () => report,
      context: { state: { messages: [] } },
      attachFileContent: vi.fn(),
    };
    created.push({ agent, finish: (text) => { report = text; gate.resolve(); }, fail: (error) => gate.reject(error), signals, toolSignals });
    return agent;
  }),
}));

// The registry is loaded first, as in the app: the tool and the graph builder import each other.
import '../../../src/tools/registry.js';
import { messageSubagentTool, spawnSubagentTool } from '../../../src/tools/subagent/index.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { clearAllSubagents, getSubagentEntriesFor } from '../../../src/services/agent/subagentRegistry.js';
import { forgetBackgroundWork, hasBackgroundWork, pendingFinishedWork, stopBackgroundWork, subscribeFinishedWork } from '../../../src/services/agent/backgroundWork.js';
import { forgetSpecialists, MAX_KEPT_SPECIALISTS } from '../../../src/services/agent/subagentSessions.js';
import { currentToolSignal, withToolCancellation } from '../../../src/services/agent/interrupt.js';

function parent(sessionName = 'code-1', config: Record<string, unknown> = {}) {
  return { agent: { sessionName, config, mcpTools: [], workspace: { readFile: () => '[ERROR] none' } }, role: 'coding', agentMode: 'build' } as any;
}
const spawn = (args: Record<string, unknown>, context = parent()): Promise<string> => withParentAgentContext(context, () => (spawnSubagentTool as any)._call(args));
const message = (args: Record<string, unknown>, context = parent()): Promise<string> => withParentAgentContext(context, () => (messageSubagentTool as any)._call(args));
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const idOf = (text: string) => /sub-\d+-\w+/.exec(text)![0];

/** A host that wakes chats is listening, as in the desktop app. */
let stopListening = () => {};
beforeEach(() => {
  stopListening = subscribeFinishedWork(() => {});
  created.length = 0;
  clearAllSubagents();
  for (const chat of ['code-1', 'code-2']) { forgetBackgroundWork(chat); forgetSpecialists(chat); }
});
afterEach(() => { stopListening(); vi.clearAllMocks(); });

describe('spawn_subagent in the background', () => {
  it('returns at once, keeps working, and leaves its report for the chat', async () => {
    const started = await spawn({ task: 'review the backend', role: 'review', label: 'Backend', run_in_background: true });
    expect(started).toMatch(/^\[STARTED\] Specialist \(review\) "Backend" is working in the background/);
    const id = idOf(started);
    await settle();
    expect(hasBackgroundWork('code-1')).toBe(true);
    expect(getSubagentEntriesFor('code-1')[0]).toMatchObject({ id, phase: 'running', background: true });
    expect(pendingFinishedWork('code-1')).toEqual([]);

    created[0].finish('auth is fine');
    await settle();
    expect(hasBackgroundWork('code-1')).toBe(false);
    expect(pendingFinishedWork('code-1')).toMatchObject([{ id, kind: 'specialist', title: 'Backend', outcome: 'finished', text: 'auth is fine' }]);
    expect(getSubagentEntriesFor('code-1')[0].phase).toBe('done');
  });

  it('is not stopped when the turn that started it is stopped', async () => {
    const turn = new AbortController();
    await withToolCancellation(turn.signal, () => spawn({ task: 'long job', run_in_background: true }));
    await settle();
    turn.abort();
    await settle();
    expect(hasBackgroundWork('code-1')).toBe(true);
    expect(created[0].signals[0]?.aborted).toBe(false);
    created[0].finish('done anyway');
    await settle();
    expect(pendingFinishedWork('code-1')[0].text).toBe('done anyway');
  });

  it('gives its tools its own stop signal, not the turn\'s', async () => {
    const turn = new AbortController();
    await withToolCancellation(turn.signal, () => spawn({ task: 'job', run_in_background: true }));
    await settle();
    const { signals, toolSignals } = created[0];
    expect(signals[0]).toBeDefined();
    expect(signals[0]).not.toBe(turn.signal);
    expect(toolSignals[0]).toBe(signals[0]);
    stopBackgroundWork('code-1', getSubagentEntriesFor('code-1')[0].id);
    await settle();
  });

  it('reports nothing when the user stops it', async () => {
    const id = idOf(await spawn({ task: 'job', run_in_background: true }));
    await settle();
    expect(stopBackgroundWork('code-2', id)).toBe(false);
    expect(stopBackgroundWork('code-1', id)).toBe(true);
    await settle();
    expect(hasBackgroundWork('code-1')).toBe(false);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    expect(getSubagentEntriesFor('code-1')[0].phase).toBe('error');
  });

  it('waits for the report where no host can tell the agent later', async () => {
    stopListening();
    const run = spawn({ task: 'job', role: 'explore', run_in_background: true });
    await settle();
    created[0].finish('waited for');
    expect(await run).toMatch(/^\[OK\] Specialist \(explore\) finished\./);
    expect(pendingFinishedWork('code-1')).toEqual([]);
  });

  it('reports a failure as failed work', async () => {
    await spawn({ task: 'job', label: 'Flaky', run_in_background: true });
    await settle();
    created[0].fail(new Error('model unavailable'));
    await settle();
    expect(pendingFinishedWork('code-1')).toMatchObject([{ title: 'Flaky', outcome: 'failed', text: 'It failed before it could report: model unavailable' }]);
  });
});

describe('message_subagent', () => {
  async function finished(label: string, context = parent()): Promise<string> {
    const run = spawn({ task: `look at ${label}`, role: 'explore', label }, context);
    await settle();
    created.at(-1)!.finish(`${label} report`);
    return idOf(await run);
  }

  it('asks the same specialist again and returns its answer', async () => {
    const id = await finished('Routes');
    const follow = message({ id, message: 'which route has no auth?' });
    await settle();
    expect(created).toHaveLength(1);
    const [prompt, , rounds] = created[0].agent.invoke.mock.calls[1];
    expect(prompt).toContain('A follow-up from the agent you work for');
    expect(prompt).toContain('Follow-up:\nwhich route has no auth?');
    expect(rounds).toBe(40);
    expect(getSubagentEntriesFor('code-1')).toMatchObject([{ id, label: 'Routes', phase: 'running' }]);

    created[0].finish('/admin has none');
    expect(await follow).toMatch(/\n\n\/admin has none$/);
  });

  it('can run the follow-up in the background', async () => {
    const id = await finished('Routes');
    expect(await message({ id, message: 'dig deeper', run_in_background: true })).toMatch(/^\[STARTED\]/);
    await settle();
    created[0].finish('deeper findings');
    await settle();
    expect(pendingFinishedWork('code-1')).toMatchObject([{ id, text: 'deeper findings' }]);
  });

  it('refuses a specialist that is still working', async () => {
    const id = idOf(await spawn({ task: 'job', run_in_background: true }));
    await settle();
    expect(await message({ id, message: 'hurry' })).toMatch(/^\[BUSY\]/);
    stopBackgroundWork('code-1', id);
    await settle();
  });

  it('treats another chat\'s specialist as missing', async () => {
    const id = await finished('Routes');
    const refused = await message({ id, message: 'hello' }, parent('code-2'));
    expect(refused).toMatch(/^\[ERROR\] No specialist/);
    expect(refused).not.toContain(id + ',');
    expect(created[0].agent.invoke).toHaveBeenCalledTimes(1);
  });

  it('keeps only the newest specialists of a chat', async () => {
    const first = await finished('First');
    for (let index = 0; index < MAX_KEPT_SPECIALISTS; index++) await finished(`Next ${index}`);
    expect(await message({ id: first, message: 'still there?' })).toMatch(/^\[ERROR\] No specialist/);
  });

  it('refuses a subagent that tries to message subagents', async () => {
    const id = await finished('Routes');
    expect(await message({ id, message: 'x' }, parent('code-1', { isSubagent: true }))).toMatch(/^\[DENIED\]/);
  });
});
