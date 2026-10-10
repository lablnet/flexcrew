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

/** Each created subagent waits on its own gate, so a test decides when it finishes. */
const created: Array<{ agent: StubAgent; finish: (report?: string) => void; fail: (error: Error) => void }> = [];

vi.mock('../../../src/agent/factory.js', () => ({
  createSubagent: vi.fn((_config: unknown, role: string) => {
    let report = `report from ${role}`;
    let settle!: { resolve: () => void; reject: (error: Error) => void };
    const gate = new Promise<void>((resolve, reject) => { settle = { resolve, reject }; });
    const agent: StubAgent = {
      config: {},
      invoke: vi.fn(() => gate),
      getLastAiContent: () => report,
      context: { state: { messages: [] } },
      attachFileContent: vi.fn(),
    };
    created.push({
      agent,
      finish: (text) => { if (text !== undefined) report = text; settle.resolve(); },
      fail: (error) => settle.reject(error),
    });
    return agent;
  }),
}));

// The registry is loaded first, as in the app: the tool and the graph builder import each other.
import '../../../src/tools/registry.js';
import { spawnSubagentTool as tool } from '../../../src/tools/subagent/index.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import { clearAllSubagents, getSubagentEntriesFor } from '../../../src/services/agent/subagentRegistry.js';
import { withToolCancellation } from '../../../src/services/agent/interrupt.js';
import { getSubagentActivity } from '../../../src/services/agent/subagentActivity.js';
import { MAX_PARALLEL_SUBAGENTS } from '../../../src/agent/delegableRoles.js';
import { SUBAGENT_FINAL_REPORT_REQUEST } from '../../../src/prompts/tools/orchestration/spawnSubagent.js';

function parent(sessionName = 'code-1', config: Record<string, unknown> = {}) {
  return {
    agent: { sessionName, config, mcpTools: [], workspace: { readFile: () => '[ERROR] none' } },
    role: 'coding',
    agentMode: 'build',
  } as any;
}

function spawn(args: { task: string; role?: string; label?: string }, context = parent()): Promise<string> {
  return withParentAgentContext(context, () => (tool as any)._call(args));
}

/** Let queued microtasks (slot grants, registrations) run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  created.length = 0;
  clearAllSubagents();
});
afterEach(() => vi.clearAllMocks());

describe('spawn_subagent', () => {
  it('runs calls from one message at the same time and returns each report', async () => {
    const a = spawn({ task: 'review backend', role: 'review', label: 'Backend' });
    const b = spawn({ task: 'review web', role: 'explore', label: 'Web' });
    await settle();

    // Both are working before either has finished.
    expect(created).toHaveLength(2);
    expect(getSubagentEntriesFor('code-1').map((entry) => [entry.label, entry.phase, entry.owner])).toEqual([
      ['Backend', 'running', 'code-1'],
      ['Web', 'running', 'code-1'],
    ]);

    created[1].finish('web findings');
    const result = await b;
    expect(result).toMatch(/^\[OK\] Specialist \(explore\) finished\. Its id is sub-\S+;/);
    expect(result.endsWith('\n\nweb findings')).toBe(true);
    created[0].finish('backend findings');
    expect(await a).toContain('backend findings');
    expect(getSubagentEntriesFor('code-1').every((entry) => entry.phase === 'done')).toBe(true);
  });

  it('tells the subagent it is one, how many rounds it has, and to end with a report', async () => {
    const run = spawn({ task: 'map the routes', role: 'explore' });
    await settle();
    const [brief, , rounds] = created[0].agent.invoke.mock.calls[0];
    expect(rounds).toBe(40);
    expect(brief).toContain('You are a subagent');
    expect(brief).toContain('about 40 tool rounds');
    expect(brief).toContain('Task:\nmap the routes');
    created[0].finish();
    await run;
  });

  it('makes calls over the limit wait, then starts them as slots free up', async () => {
    const runs = Array.from({ length: MAX_PARALLEL_SUBAGENTS + 2 }, (_, index) => spawn({ task: `part ${index}`, role: 'explore' }));
    await settle();
    expect(created).toHaveLength(MAX_PARALLEL_SUBAGENTS);
    expect(getSubagentEntriesFor('code-1').filter((entry) => entry.phase === 'idle')).toHaveLength(2);

    created[0].finish();
    await runs[0];
    await settle();
    expect(created).toHaveLength(MAX_PARALLEL_SUBAGENTS + 1);

    for (let index = 1; index < MAX_PARALLEL_SUBAGENTS + 2; index++) {
      await settle();
      created[index].finish();
      await runs[index];
    }
    expect(getSubagentEntriesFor('code-1').every((entry) => entry.phase === 'done')).toBe(true);
  });

  it('does not let one chat use up another chat\'s slots', async () => {
    const first = Array.from({ length: MAX_PARALLEL_SUBAGENTS }, () => spawn({ task: 'a', role: 'explore' }, parent('code-1')));
    const other = spawn({ task: 'b', role: 'explore' }, parent('code-2'));
    await settle();
    expect(created).toHaveLength(MAX_PARALLEL_SUBAGENTS + 1);
    expect(getSubagentEntriesFor('code-2')).toHaveLength(1);
    created.forEach((entry) => entry.finish());
    await Promise.all([...first, other]);
  });

  it('stops a waiting call when the turn is stopped, without ever creating its agent', async () => {
    const stop = new AbortController();
    const running = Array.from({ length: MAX_PARALLEL_SUBAGENTS }, () => spawn({ task: 'a', role: 'explore' }));
    const waiting = withToolCancellation(stop.signal, () => spawn({ task: 'late', role: 'review' }));
    await settle();
    stop.abort();
    expect(await waiting).toBe('[STOPPED] The specialist (review) was stopped before it finished.');
    expect(created).toHaveLength(MAX_PARALLEL_SUBAGENTS);
    expect(getSubagentEntriesFor('code-1').filter((entry) => entry.phase === 'error')).toHaveLength(1);
    created.forEach((entry) => entry.finish());
    await Promise.all(running);
  });

  it('reports a stopped subagent as stopped and frees its slot', async () => {
    const stop = new AbortController();
    const run = withToolCancellation(stop.signal, () => spawn({ task: 'a', role: 'explore' }));
    await settle();
    stop.abort();
    created[0].fail(new Error('Interrupted'));
    expect(await run).toContain('[STOPPED]');

    // The slot came back: a full set can start again.
    const next = Array.from({ length: MAX_PARALLEL_SUBAGENTS }, () => spawn({ task: 'b', role: 'explore' }));
    await settle();
    expect(created).toHaveLength(1 + MAX_PARALLEL_SUBAGENTS);
    created.forEach((entry) => entry.finish());
    await Promise.all(next);
  });

  it('asks for a final report when the subagent runs out of rounds, and marks it incomplete', async () => {
    const run = spawn({ task: 'audit everything', role: 'review' });
    await settle();
    const { agent } = created[0];
    agent.invoke.mockReset();
    agent.invoke.mockResolvedValueOnce(undefined);
    created[0].fail(new Error('This turn reached its execution limit. Generated messages and completed work were retained.'));
    const result = await run;
    expect(agent.invoke).toHaveBeenCalledWith(SUBAGENT_FINAL_REPORT_REQUEST, undefined, 1, expect.anything());
    expect(result).toContain('[INCOMPLETE]');
    expect(result).toContain('report from review');
    expect(getSubagentEntriesFor('code-1')[0].phase).toBe('done');
  });

  it('returns other failures as errors', async () => {
    const run = spawn({ task: 'a', role: 'explore' });
    await settle();
    created[0].fail(new Error('model unavailable'));
    expect(await run).toBe('[ERROR] Specialist execution failed: model unavailable');
    expect(getSubagentEntriesFor('code-1')[0].phase).toBe('error');
  });

  it('refuses a subagent that tries to start subagents', async () => {
    const result = await spawn({ task: 'nested' }, parent('sub-1', { isSubagent: true }));
    expect(result).toContain('[DENIED]');
    expect(created).toHaveLength(0);
  });

  it('records the steps, the streamed text and the report for someone watching', async () => {
    const run = spawn({ task: 'map the routes', role: 'explore' });
    await settle();
    const id = getSubagentEntriesFor('code-1')[0].id;
    const { agent } = created[0];
    const watcher = agent.invoke.mock.calls[0][3].callbacks[0];

    watcher.handleLLMNewToken('Looking ');
    watcher.handleLLMNewToken('around');
    expect(getSubagentActivity(id).text).toBe('Looking around');

    (agent.onToolStart as (name: string, input: unknown) => void)('read_file', { path: 'src/api.ts' });
    expect(getSubagentActivity(id).steps.map((step) => step.label)).toEqual(['Read · api.ts']);
    expect(getSubagentActivity(id).text).toBe('');

    created[0].finish('Routes are in src/api.ts.');
    await run;
    expect(getSubagentActivity(id).report).toBe('Routes are in src/api.ts.');
  });

  it('hands back the notes when the subagent ends without a final report', async () => {
    const run = spawn({ task: 'inventory the backend', role: 'explore' });
    await settle();
    const ai = (content: string) => ({ getType: () => 'ai', content });
    created[0].agent.context.state.messages.push(ai('Found 12 routes in src/api.'), { getType: () => 'tool', content: 'ignored' }, ai(''));
    created[0].finish('');
    const result = await run;
    expect(result).toContain('[NOTES ONLY]');
    expect(result).toContain('Found 12 routes in src/api.');
    expect(result).not.toContain('ignored');
  });

  it('says plainly when the subagent wrote nothing at all', async () => {
    const run = spawn({ task: 'inventory the backend', role: 'explore' });
    await settle();
    created[0].finish('');
    expect(await run).toContain('[NO REPORT]');
  });
});
