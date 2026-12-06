import { describe, expect, it } from 'vitest';
import {
  MAX_STEERING_ADDITIONS,
  PilotSessionMachine,
  PilotSteering,
  PlanRunner,
  SafetyGate,
  TaskRunner,
  createPilotSession,
  type ExecutorPort,
  type PlanRequest,
  type PlannerPort,
} from '../../../src/services/flexPilot/index.js';

describe('PilotSteering', () => {
  it('refuses empty and over-long words, keeps the newest, and cuts the bound turn short', () => {
    const steering = new PilotSteering();
    expect(steering.add('  ')).toBe('say what to change');
    expect(steering.add(42)).toBe('say what to change');
    expect(steering.add('x'.repeat(5000))).toMatch(/longer than/);
    const run = new AbortController();
    const turn = steering.beginTurn(run.signal);
    expect(turn.aborted).toBe(false);
    expect(steering.add('the other file')).toBeNull();
    expect(turn.aborted).toBe(true);
    expect(steering.take()).toEqual(['the other file']);
    expect(steering.pending).toBe(false);
    expect(steering.task('rename it')).toBe('rename it\nThe user then added (newest last; it wins over the request where they differ):\n- the other file');
    for (let i = 0; i < MAX_STEERING_ADDITIONS + 3; i++) steering.add(`w${i}`);
    expect(steering.take()).toHaveLength(MAX_STEERING_ADDITIONS);
  });

  it('starts a turn already cut short when words wait, and ends it with the run', () => {
    const steering = new PilotSteering();
    steering.add('also save');
    expect(steering.beginTurn(new AbortController().signal).aborted).toBe(true);
    steering.take();
    const run = new AbortController();
    const turn = steering.beginTurn(run.signal);
    run.abort();
    expect(turn.aborted).toBe(true);
  });
});

describe('steering a running task', () => {
  it('drops the rest of the old plan and plans again with the words added', async () => {
    const session = new PilotSessionMachine(createPilotSession('p1', 'background', 'com.example.app'));
    const steering = new PilotSteering();
    const requests: PlanRequest[] = [];
    const planner: PlannerPort = {
      async *plan(request) {
        requests.push(request);
        if (requests.length === 1) {
          yield 'click 1 1\n';
          await new Promise((resolve) => setTimeout(resolve, 5));
          // The user speaks while the rest of the plan is still streaming.
          steering.add('no, use the blue button');
          yield 'click 2 2\nclick 3 3\n';
          return;
        }
        yield 'click 9 9\ndone "pressed blue"\n';
      },
    };
    const ran: string[] = [];
    const executor: ExecutorPort = { execute: async (c) => (ran.push(c.raw), { ok: true }) };
    let changes = 0;
    const runner = new PlanRunner({ planner, executor, session, gate: new SafetyGate({ platform: 'darwin', textRules: () => null }), parser: { width: 800, height: 600 } });
    const task = new TaskRunner({ session, planner: runner, observer: { observe: async () => ({ frame: `f${++changes}`, changes }) }, steering, limits: { maxTurns: 1 } });
    const result = await task.run('press the button', 'user', new AbortController().signal);
    expect(ran).toEqual(['click 1 1', 'click 9 9']);
    expect(result).toMatchObject({ status: 'done', summary: 'pressed blue', commands: 2 });
    expect(requests[1]!.task).toContain('- no, use the blue button');
    expect(requests[1]!.feedback.join(' ')).toMatch(/changed the task/);
    // The steered turn was given back, so a one-turn limit still had room to finish.
    expect(requests[1]!.maxTurns).toBe(2);
  });
});
