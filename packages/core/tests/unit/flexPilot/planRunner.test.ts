import { describe, expect, it } from 'vitest';
import {
  PilotSessionMachine,
  PlanRunner,
  SafetyGate,
  createPilotSession,
  type ExecutorPort,
  type PilotCommand,
  type PilotMode,
  type PlanEvent,
  type PlannerPort,
  type StreamChunk,
  type TextRules,
  type ActionTiming,
  actionClocks,
} from '../../../src/services/flexPilot/index.js';

const noRules: TextRules = () => null;

/** A planner that streams `chunks`, optionally waiting before each. */
function planner(chunks: StreamChunk[], opts: { delayMs?: number; failAfter?: number } = {}): PlannerPort & { aborted: boolean } {
  const p = {
    aborted: false,
    async *plan(_request: unknown, signal: AbortSignal) {
      signal.addEventListener('abort', () => (p.aborted = true));
      let i = 0;
      for (const chunk of chunks) {
        if (opts.failAfter !== undefined && i++ >= opts.failAfter) throw new TypeError('socket closed');
        if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
        if (signal.aborted) return;
        yield chunk;
      }
    },
  };
  return p;
}

function executor(fail?: (c: PilotCommand) => string | undefined): ExecutorPort & { ran: string[] } {
  const ran: string[] = [];
  return {
    ran,
    async execute(command) {
      ran.push(command.raw);
      const error = fail?.(command);
      return error ? { ok: false, error } : { ok: true };
    },
  };
}

function setup(mode: PilotMode, chunks: StreamChunk[], opts: { exec?: ExecutorPort; confirm?: boolean | (() => Promise<boolean>); textRules?: TextRules; plannerOpts?: { delayMs?: number; failAfter?: number } } = {}) {
  const session = new PilotSessionMachine(createPilotSession('p1', mode, 'com.example.app'));
  if (mode === 'drive') session.dispatch({ type: 'consent', app: 'com.example.app', given: true });
  session.dispatch({ type: 'request', text: 'find Jev', origin: 'user' });
  const exec = opts.exec ?? executor();
  const events: PlanEvent[] = [];
  const p = planner(chunks, opts.plannerOpts);
  const confirm =
    opts.confirm === undefined ? undefined : typeof opts.confirm === 'function' ? opts.confirm : async () => opts.confirm as boolean;
  const runner = new PlanRunner({
    planner: p,
    executor: exec,
    gate: new SafetyGate({ platform: 'darwin', textRules: opts.textRules ?? noRules }),
    session,
    confirm,
    parser: { width: 800, height: 600 },
    assessContext: () => ({ targets: [{ role: 'AXSearchField', title: 'Search' }] }),
    onEvent: (e) => events.push(e),
  });
  const summary = () => events.map((e) => (e.type === 'command' ? `${e.outcome}: ${e.command.raw}` : e.type === 'message' ? `message: ${e.command.raw}` : `rejected: ${e.raw}`));
  return { session, runner, exec: exec as ReturnType<typeof executor>, events, summary, planner: p, run: () => runner.run({ task: 'find Jev', mode }, new AbortController().signal) };
}

describe('PlanRunner', () => {
  it('runs streamed lines in order as they complete', async () => {
    const t = setup('background', ['click 10 ', '20\ntype "Jev"\npress return\n', 'done "Found Jev"']);
    const outcome = await t.run();
    expect(outcome).toEqual({ status: 'done', ran: 3, note: 'Found Jev', actions: ['click 10 20', 'type "Jev"', 'press return'], said: [], notes: [] });
    expect(t.exec.ran).toEqual(['click 10 20', 'type "Jev"', 'press return']);
    expect(t.summary()).toEqual(['dispatched: click 10 20', 'dispatched: type "Jev"', 'dispatched: press return', 'message: done "Found Jev"']);
    expect(t.session.state).toMatchObject({ phase: 'working', steps: 3 });
  });

  it('posts nothing in a dry run and shows what would ask without asking', async () => {
    let asked = false;
    const t = setup('dry-run', ['click 10 20\npress cmd+delete\n'], { confirm: async () => (asked = true) });
    const outcome = await t.run();
    expect(t.exec.ran).toEqual([]);
    expect(asked).toBe(false);
    expect(outcome).toMatchObject({ status: 'ended', ran: 2 });
    expect(t.events.map((e) => e.type === 'command' && e.verdict?.action)).toEqual(['allow', 'confirm']);
  });

  it('refuses an acting command in Guide and ends the turn', async () => {
    const t = setup('guide', ['point 10 20 "here"\nclick 10 20\nwait 100\n']);
    const outcome = await t.run();
    expect(outcome).toMatchObject({ status: 'denied', note: 'guide_mode: Guide never acts' });
    expect(t.exec.ran).toEqual(['point 10 20 "here"']);
  });

  it('stops everything after a denied or declined command', async () => {
    const declined = setup('background', ['press cmd+delete\nclick 1 1\n'], { confirm: false });
    expect(await declined.run()).toMatchObject({ status: 'denied', note: 'deletes: cmd+delete (not confirmed)' });
    expect(declined.exec.ran).toEqual([]);

    const accepted = setup('background', ['press cmd+delete\nclick 1 1\n'], { confirm: true });
    expect(await accepted.run()).toMatchObject({ status: 'ended', ran: 2 });
    expect(accepted.exec.ran).toEqual(['press cmd+delete', 'click 1 1']);

    const denyText: TextRules = (text) => (text.includes('rm -rf') ? { action: 'deny', reason: 'dangerous shell text' } : null);
    const denied = setup('background', ['type "rm -rf /"\nclick 1 1\n'], { textRules: denyText, confirm: true });
    expect(await denied.run()).toMatchObject({ status: 'denied', note: 'dangerous shell text' });
    expect(denied.exec.ran).toEqual([]);
  });

  it('shows the session waiting for the user while a confirmation is open', async () => {
    let phase = '';
    const t = setup('background', ['press cmd+delete\n'], {
      confirm: async () => {
        phase = t.session.state.phase;
        return true;
      },
    });
    await t.run();
    expect(phase).toBe('confirming');
    expect(t.session.state.phase).toBe('working');
  });

  it('ends the turn at a rejected line and at a failed command', async () => {
    const rejected = setup('background', ['click 1 1\nclick 9999 1\nclick 2 2\n']);
    expect(await rejected.run()).toMatchObject({ status: 'rejected', ran: 1 });
    expect(rejected.exec.ran).toEqual(['click 1 1']);

    const failing = setup('background', ['click 1 1\nclick 2 2\n'], { exec: executor((c) => (c.raw === 'click 1 1' ? 'target_gone' : undefined)) });
    expect(await failing.run()).toMatchObject({ status: 'failed', note: 'target_gone', ran: 0 });
    expect((failing.exec as ReturnType<typeof executor>).ran).toEqual(['click 1 1']);
  });

  it('runs nothing after Stop and closes the planner stream', async () => {
    const exec = executor();
    const t = setup('background', ['click 1 1\n', 'click 2 2\n', 'click 3 3\n'], { exec, plannerOpts: { delayMs: 15 } });
    const running = t.run();
    await new Promise((r) => setTimeout(r, 25));
    t.session.dispatch({ type: 'stop' });
    const outcome = await running;
    expect(outcome.status).toBe('stopped');
    expect(exec.ran).toEqual(['click 1 1']);
    expect(t.planner.aborted).toBe(true);
  });

  it('reports a failing planner and a diverged stream', async () => {
    const failing = setup('background', ['click 1 1\n', 'click 2 2\n'], { plannerOpts: { failAfter: 1 } });
    expect(await failing.run()).toMatchObject({ status: 'planner_failed', note: 'TypeError', ran: 1 });

    const diverged = setup('background', [
      { text: 'click 1 1\n', offset: 0, attempt: 0 },
      { text: 'click 5 5\n', offset: 0, attempt: 1 },
    ]);
    expect(await diverged.run()).toMatchObject({ status: 'diverged', ran: 1 });
  });

  it('refuses to start without a task being planned', async () => {
    const t = setup('background', ['click 1 1\n']);
    t.session.dispatch({ type: 'stop' });
    expect(await t.run()).toMatchObject({ status: 'stopped', ran: 0 });
    expect(t.exec.ran).toEqual([]);
  });

  it('cuts a turn that runs too many commands', async () => {
    const t = setup('background', [Array.from({ length: 45 }, (_, i) => `click ${i} 1`).join('\n') + '\n']);
    const outcome = await t.run();
    expect(outcome).toMatchObject({ status: 'ended', ran: 40, note: 'stopped after 40 commands' });
  });

  it('times each command on the clock it is given, without its content', async () => {
    const session = new PilotSessionMachine(createPilotSession('p1', 'background', 'com.example.app'));
    session.dispatch({ type: 'request', text: 'find Jev', origin: 'user' });
    let now = 100;
    const timings: ActionTiming[] = [];
    // Each chunk arrives 10 ms after the one before; posting takes 5 ms.
    const runner = new PlanRunner({
      planner: {
        async *plan() {
          for (const chunk of ['click 10 ', '20\ntype "secret words"\n', 'press return\n']) {
            now += 10;
            yield chunk;
          }
        },
      },
      executor: { execute: async () => { now += 5; return { ok: true }; } },
      gate: new SafetyGate({ platform: 'darwin', textRules: noRules }),
      session,
      parser: { width: 800, height: 600 },
      assessContext: () => ({ targets: [{ role: 'AXSearchField', title: 'Search' }] }),
      clock: { now: () => now },
      frameAt: () => 90,
      onTiming: (t) => timings.push(t),
    });
    await runner.run({ task: 'find Jev', mode: 'background', turn: 2 }, new AbortController().signal);
    expect(timings.map((t) => [t.turn, t.index, t.verb, t.outcome])).toEqual([
      [2, 0, 'click', 'dispatched'],
      [2, 1, 'type', 'dispatched'],
      [2, 2, 'press', 'dispatched'],
    ]);
    // The click began in the first chunk (110) and ended in the second (120); the type line began and ended in the second.
    expect(timings[0].marks).toMatchObject({ frameAt: 90, requestAt: 100, lineStartAt: 110, lineDoneAt: 120 });
    expect(timings[1].marks).toMatchObject({ lineStartAt: 120, lineDoneAt: 120 });
    expect(timings[2].marks).toMatchObject({ lineStartAt: 130, lineDoneAt: 130 });
    expect(actionClocks(timings[0].marks)).toMatchObject({ observation: 10, inference: 10, line: 10 });
    // Posting overlaps the stream, so it ends after the line did plus the 5 ms the post takes.
    for (const t of timings) expect(t.marks.dispatchedAt).toBeGreaterThanOrEqual((t.marks.lineDoneAt as number) + 5);
    expect(JSON.stringify(timings)).not.toContain('secret');
  });

  it('times refused commands too, without a dispatch mark', async () => {
    const session = new PilotSessionMachine(createPilotSession('p1', 'guide', 'com.example.app'));
    session.dispatch({ type: 'request', text: 'show me', origin: 'user' });
    const timings: ActionTiming[] = [];
    const runner = new PlanRunner({
      planner: { async *plan() { yield 'click 1 1\n'; } },
      executor: { execute: async () => ({ ok: true }) },
      gate: new SafetyGate({ platform: 'darwin', textRules: noRules }),
      session,
      parser: { width: 800, height: 600 },
      clock: { now: () => 5 },
      onTiming: (t) => timings.push(t),
    });
    await runner.run({ task: 'show me', mode: 'guide' }, new AbortController().signal);
    expect(timings).toHaveLength(1);
    expect(timings[0]).toMatchObject({ verb: 'click', outcome: 'refused' });
    expect(timings[0].marks.dispatchedAt).toBeUndefined();
  });
});
