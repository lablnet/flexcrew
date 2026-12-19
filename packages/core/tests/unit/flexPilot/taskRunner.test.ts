import { describe, expect, it } from 'vitest';
import {
  UNCHANGED_FEEDBACK,
  DEFAULT_TASK_LIMITS,
  PilotSessionMachine,
  PlanRunner,
  SafetyGate,
  TaskRunner,
  createPilotSession,
  type ExecutorPort,
  type ObservationPort,
  type PilotMode,
  type PlanRequest,
  type PlannerPort,
  type StepDonePort,
} from '../../../src/services/flexPilot/index.js';

/** A planner that answers turn by turn from `turns`, recording what it was asked. */
function scripted(turns: string[]): PlannerPort & { requests: PlanRequest[] } {
  const requests: PlanRequest[] = [];
  return {
    requests,
    async *plan(request) {
      requests.push(request);
      yield turns[requests.length - 1] ?? 'say "nothing left"\n';
    },
  };
}

function setup(
  mode: PilotMode,
  turns: string[],
  opts: { screen?: () => number; unchanged?: boolean; verifier?: StepDonePort; noScreen?: boolean; maxTurns?: number; deny?: boolean; fail?: (raw: string) => string | undefined } = {},
) {
  const session = new PilotSessionMachine(createPilotSession('p1', mode, 'com.example.app'));
  const planner = scripted(turns);
  const ran: string[] = [];
  const executor: ExecutorPort = {
    async execute(command) {
      ran.push(command.raw);
      const error = opts.fail?.(command.raw);
      return error ? { ok: false, error } : { ok: true };
    },
  };
  let changes = 0;
  const looks: Array<boolean | undefined> = [];
  const observer: ObservationPort = {
    async observe(_signal, options) {
      looks.push(options?.afterInput);
      if (opts.noScreen) return null;
      changes = opts.screen ? opts.screen() : changes + 1;
      return { frame: `frame-${changes}`, changes, ...(opts.unchanged && options?.afterInput ? { unchanged: true } : {}) };
    },
  };
  const runner = new PlanRunner({
    planner,
    executor,
    session,
    gate: new SafetyGate({ platform: 'darwin', textRules: () => null }),
    confirm: async () => !opts.deny,
    parser: { width: 800, height: 600 },
    assessContext: () => ({ targets: [{ role: 'AXSearchField', title: 'Search' }] }),
  });
  const waits: number[] = [];
  const task = new TaskRunner({
    session,
    planner: runner,
    observer,
    verifier: opts.verifier,
    limits: { maxTurns: opts.maxTurns ?? 6 },
    wait: async (ms) => void waits.push(ms),
  });
  return { session, planner, ran, waits, looks, run: () => task.run('find Jev', 'user', new AbortController().signal) };
}

describe('TaskRunner', () => {
  it('asks the look after a turn that posted input to wait for the screen, and says when it did not change', async () => {
    const t = setup('background', ['note "looking"\n', 'click 10 20\n', 'done "found"\n'], { unchanged: true });
    await t.run();
    expect(t.looks.slice(0, 3)).toEqual([false, false, true]);
    expect(t.planner.requests[1].feedback).not.toContain(UNCHANGED_FEEDBACK);
    expect(t.planner.requests[2].feedback).toContain(UNCHANGED_FEEDBACK);
  });

  it('never waits after a Plan-only turn, which posts nothing', async () => {
    const t = setup('dry-run', ['click 10 20\n', 'done "found"\n'], { unchanged: true });
    await t.run();
    expect(t.looks.every((after) => after === false)).toBe(true);
  });

  it('tells each turn its number, the earlier notes and the commands that ran', async () => {
    const t = setup('background', ['note "search field is top right"\nclick 10 20\n', 'done "found"\n'], { maxTurns: 4 });
    const result = await t.run();
    expect(result.status).toBe('done');
    expect(t.planner.requests.map((r) => [r.turn, r.maxTurns])).toEqual([[1, 4], [2, 4]]);
    expect(t.planner.requests[0].notes).toEqual([]);
    expect(t.planner.requests[1].notes).toEqual(['search field is top right']);
    expect(t.planner.requests[1].confirmed).toEqual(['click 10 20']);
  });

  it('plans again with feedback until the planner says done', async () => {
    const t = setup('background', ['click 1 1\n', 'click 9999 1\n', 'click 2 2\ndone "Found Jev"\n']);
    const result = await t.run();
    expect(result).toEqual({ status: 'done', summary: 'Found Jev', turns: 3, commands: 2 });
    expect(t.ran).toEqual(['click 1 1', 'click 2 2']);
    expect(t.planner.requests[2].feedback?.join('\n')).toContain('Your last turn stopped: point 9999,1 outside screenshot');
    expect(t.planner.requests.map((r) => r.frame)).toEqual(['frame-1', 'frame-2', 'frame-3']);
    expect(t.session.state).toMatchObject({ phase: 'done', note: 'Found Jev' });
  });

  it('ends when the planner only talks: it needs the user', async () => {
    const t = setup('background', ['say "Which Jev do you mean?"\n']);
    expect(await t.run()).toMatchObject({ status: 'asked', summary: 'Which Jev do you mean?', turns: 1 });
    expect(t.session.state.phase).toBe('done');
  });

  it('ends a Guide task after one shown turn', async () => {
    const t = setup('guide', ['point 10 10 "Search here"\nsay "Type the name in the search field"\n']);
    expect(await t.run()).toMatchObject({ status: 'done', summary: 'Type the name in the search field' });
  });

  it('ends the task on any denial', async () => {
    const t = setup('background', ['press cmd+delete\n', 'click 1 1\n'], { deny: true });
    expect(await t.run()).toMatchObject({ status: 'denied', summary: 'deletes: cmd+delete (not confirmed)', turns: 1 });
    expect(t.ran).toEqual([]);
    expect(t.session.state.phase).toBe('error');
  });

  it('warns once, then ends as stuck on the same actions on an unchanged screen', async () => {
    const t = setup('background', Array(6).fill('click 1 1\n'), { screen: () => 7 });
    const result = await t.run();
    expect(result).toMatchObject({ status: 'stuck', turns: 3 });
    expect(t.planner.requests[2].feedback?.join('\n')).toContain('exactly the same actions');
  });

  it('ends as stuck when the same line fails the same way three turns in a row, saying why', async () => {
    const t = setup('background', Array(6).fill('open "Notes"\n'), { fail: () => 'Notes is not allowed yet' });
    const result = await t.run();
    expect(result).toMatchObject({ status: 'stuck', turns: 3 });
    expect(result.summary).toBe('open "Notes" failed: Notes is not allowed yet (3 times in a row)');
    expect(t.planner.requests[1]!.feedback?.join('\n')).toContain('open "Notes" failed: Notes is not allowed yet');
    expect(t.planner.requests[2]!.feedback?.join('\n')).toContain('Doing it again will fail again');
  });

  it('counts only failures in a row, and only the same one', async () => {
    let n = 0;
    // Fails, works, fails, fails, works...: never three of the same failure in a row.
    const t = setup('background', Array(6).fill('open "Notes"\n'), { fail: () => ([1, 3, 4].includes(++n) ? 'busy' : undefined), maxTurns: 5 });
    expect((await t.run()).status).not.toBe('stuck');
    let m = 0;
    const other = setup('background', Array(6).fill('open "Notes"\n'), { fail: () => `error ${++m}`, maxTurns: 4 });
    expect((await other.run()).status).toBe('max_turns');
  });

  it('keeps going when the same action changes the screen', async () => {
    const t = setup('background', Array(3).fill('scroll 1 1 0 5\n'), { maxTurns: 3 });
    expect(await t.run()).toMatchObject({ status: 'max_turns', turns: 3, commands: 3 });
  });

  it('checks a claimed done after acting', async () => {
    const scores = [0.2, 0.3, 0.9];
    const verifier: StepDonePort = { stepDone: async () => scores.shift() ?? null };
    const t = setup('background', ['click 1 1\ndone "Sent"\n', 'click 2 2\ndone "Sent"\n'], { verifier });
    expect(await t.run()).toMatchObject({ status: 'done', turns: 2 });
    expect(t.planner.requests[1].feedback?.join('\n')).toContain('not done yet (p=0.30)');

    const silent = setup('background', ['click 1 1\ndone "Sent"\n'], { verifier: { stepDone: async () => Number.NaN } });
    expect(await silent.run()).toMatchObject({ status: 'unverified', summary: 'Sent' });
    expect(silent.session.state.phase).toBe('error');
  });

  it('looks once more after a short wait before saying the task is not done', async () => {
    const scores = [0.1, 0.8];
    const frames: unknown[] = [];
    const verifier: StepDonePort = {
      stepDone: async (_task, _summary, frame) => (frames.push(frame), scores.shift() ?? null),
    };
    const t = setup('background', ['click 1 1\ndone "Saved"\n'], { verifier });
    expect(await t.run()).toMatchObject({ status: 'done', turns: 1, summary: 'Saved' });
    expect(t.waits).toEqual([DEFAULT_TASK_LIMITS.settleMs]);
    expect(new Set(frames).size).toBe(2);
  });

  it('checks a done written alone after earlier turns acted', async () => {
    const asked: string[] = [];
    const verifier: StepDonePort = { stepDone: async (_task, summary) => (asked.push(summary), 0.9) };
    const t = setup('background', ['click 1 1\n', 'done "Saved"\n'], { verifier });
    expect(await t.run()).toMatchObject({ status: 'done', turns: 2 });
    expect(asked).toEqual(['Saved']);
  });

  it('does not check a task that posted nothing', async () => {
    let asked = 0;
    const t = setup('background', ['done "Nothing to do"\n'], { verifier: { stepDone: async () => (asked++, 0) } });
    expect(await t.run()).toMatchObject({ status: 'done' });
    expect(asked).toBe(0);
  });

  it('does not check a done in a dry run', async () => {
    const verifier: StepDonePort = { stepDone: async () => 0 };
    const t = setup('dry-run', ['click 1 1\ndone "Would click"\n'], { verifier });
    expect(await t.run()).toMatchObject({ status: 'done', commands: 1 });
    expect(t.ran).toEqual([]);
  });

  it('refuses while another task runs, and reports a missing screen', async () => {
    const t = setup('background', ['click 1 1\n']);
    t.session.dispatch({ type: 'request', text: 'other', origin: 'user' });
    expect(await t.run()).toMatchObject({ status: 'refused', summary: 'busy' });
    const blind = setup('background', ['click 1 1\n'], { noScreen: true });
    expect(await blind.run()).toMatchObject({ status: 'error', summary: 'the screen is not available', turns: 0 });
  });

  it('stops at once on Stop and leaves the session to the new generation', async () => {
    const t = setup('background', ['click 1 1\n', 'click 2 2\n']);
    const stopping = new AbortController();
    const session = t.session;
    session.subscribe((s) => {
      if (s.steps === 1) session.dispatch({ type: 'stop' });
    });
    const result = await new TaskRunner({
      session,
      planner: new PlanRunner({
        planner: scripted(['click 1 1\nclick 2 2\n']),
        executor: { execute: async () => ({ ok: true }) },
        session,
        gate: new SafetyGate({ platform: 'darwin', textRules: () => null }),
        parser: { width: 800, height: 600 },
      }),
      observer: { observe: async () => ({ frame: 'f', changes: 0 }) },
    }).run('find Jev', 'user', stopping.signal);
    expect(result.status).toBe('stopped');
    expect(session.state).toMatchObject({ phase: 'idle', task: null });
  });
});
