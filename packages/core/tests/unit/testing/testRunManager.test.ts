import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TerminalProcess, TerminalProcessFactory, TerminalSpawnRequest } from '../../../src/services/terminal/ports.js';
import { TEST_RUN_LIMITS, TestRunError, TestRunManager, type TestRunState } from '../../../src/services/testing/testRunManager.js';

class FakeProcess implements TerminalProcess {
  data: (d: string) => void = () => undefined;
  exit: (c: number | null) => void = () => undefined;
  killed = 0;
  write() {}
  kill() { this.killed++; this.exit(null); }
  onData(l: (d: string) => void) { this.data = l; }
  onExit(l: (c: number | null) => void) { this.exit = l; }
}

function setup(scripts: Record<string, string> = { test: 'vitest run', 'test:watch': 'vitest' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-testrun-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts }));
  const spawned: Array<{ request: TerminalSpawnRequest; process: FakeProcess }> = [];
  const factory: TerminalProcessFactory = {
    spawn(request) {
      const process = new FakeProcess();
      spawned.push({ request, process });
      return process;
    },
  };
  let clock = 1000;
  const timers: Array<{ action: () => void; ms: number; cancelled: boolean }> = [];
  const manager = new TestRunManager({
    processes: factory,
    environment: () => ({ PATH: '/bin' }),
    // The expected command lines below are POSIX ones; how cmd.exe is quoted is tested in testCommands.test.ts.
    posixShell: true,
    now: () => (clock += 10),
    setTimer: (action, ms) => { const timer = { action, ms, cancelled: false }; timers.push(timer); return () => { timer.cancelled = true; }; },
  });
  const events: TestRunState[] = [];
  manager.subscribe(state => events.push(state));
  return { dir, manager, spawned, timers, events };
}

const FAILING_TAP = 'TAP version 13\nok 1 - adds\nnot ok 2 - subtracts\n  ---\n  message: expected 1 to be 2\n  ...\n1..2\n';

describe('TestRunManager', () => {
  it('offers the project commands and leaves watchers out', () => {
    const { dir, manager } = setup();
    expect(manager.commands(dir).commands.map(c => c.name)).toEqual(['test']);
  });

  it('runs the chosen command in the folder with the given environment, one run per chat', () => {
    const { dir, manager, spawned } = setup();
    const state = manager.start('chat-a', dir, 'test');
    expect(state).toMatchObject({ status: 'running', command: { name: 'test' } });
    expect(spawned[0].request).toMatchObject({ cwd: dir, env: { PATH: '/bin' } });
    expect(spawned[0].request.command).toContain('test');
    expect(() => manager.start('chat-a', dir)).toThrow(/already running/);
    // Another chat is independent.
    expect(manager.start('chat-b', dir).status).toBe('running');
    expect(manager.snapshot('chat-a').owner).toBe('chat-a');
  });

  it('reads the report when the run ends and says passed or failed', () => {
    const { dir, manager, spawned, events } = setup();
    manager.start('c', dir);
    spawned[0].process.data(FAILING_TAP);
    spawned[0].process.exit(1);
    const done = manager.snapshot('c');
    expect(done.status).toBe('failed');
    expect(done.exitCode).toBe(1);
    expect(done.report).toMatchObject({ format: 'tap', failed: 1, passed: 1 });
    expect(done.report!.failures[0].name).toContain('subtracts');
    expect(done.tail).toBe('');
    expect(events.map(e => e.status)).toEqual(['running', 'failed']);

    manager.start('c', dir);
    spawned[1].process.data('TAP version 13\nok 1 - fine\n1..1\n');
    spawned[1].process.exit(0);
    expect(manager.snapshot('c').status).toBe('passed');
  });

  it('keeps the end of the output when its format cannot be read, with escape codes removed', () => {
    const { dir, manager, spawned } = setup();
    manager.start('c', dir);
    spawned[0].process.data('\u001b[31mcompiling…\u001b[0m\nsomething odd\n');
    spawned[0].process.exit(2);
    const done = manager.snapshot('c');
    expect(done.report).toBeNull();
    expect(done.tail).toContain('something odd');
    expect(done.tail).not.toContain('\u001b');
  });

  it('a zero exit with failures in the report is still failed; Stop ends a run as stopped', () => {
    const { dir, manager, spawned } = setup();
    manager.start('c', dir);
    spawned[0].process.data(FAILING_TAP);
    spawned[0].process.exit(0);
    expect(manager.snapshot('c').status).toBe('failed');
    manager.start('c', dir);
    manager.stop('c');
    expect(spawned[1].process.killed).toBe(1);
    expect(manager.snapshot('c').status).toBe('stopped');
    manager.stop('c');
    expect(spawned[1].process.killed).toBe(1);
  });

  it('stops a run that never ends and cancels the timer when it ends by itself', () => {
    const { dir, manager, spawned, timers } = setup();
    manager.start('c', dir);
    expect(timers[0].ms).toBe(TEST_RUN_LIMITS.maxMs);
    timers[0].action();
    expect(manager.snapshot('c')).toMatchObject({ status: 'stopped', message: expect.stringContaining('minutes') });
    manager.start('c', dir);
    spawned[1].process.exit(0);
    expect(timers[1].cancelled).toBe(true);
  });

  it('explains a missing command, an unknown name and a process that cannot start', () => {
    const { dir, manager } = setup({});
    expect(() => manager.start('c', dir)).toThrow(TestRunError);
    const named = setup();
    expect(() => named.manager.start('c', named.dir, 'nope')).toThrow(/No test named/);
    const broken = new TestRunManager({
      processes: { spawn() { throw new Error('spawn failed'); } },
      environment: () => ({}), now: () => 1, setTimer: () => () => undefined,
    });
    expect(broken.start('c', named.dir)).toMatchObject({ status: 'error', message: 'spawn failed' });
  });

  it('forgets a chat on close and stops its run; never loses a running chat to make room', () => {
    const { dir, manager, spawned } = setup();
    manager.start('c', dir);
    manager.closeOwner('c');
    expect(spawned[0].process.killed).toBe(1);
    expect(manager.snapshot('c').status).toBe('idle');
    for (let i = 0; i < TEST_RUN_LIMITS.owners + 5; i++) {
      manager.start(`chat-${i}`, dir);
      if (i % 2) spawned.at(-1)!.process.exit(0);
    }
    expect(manager.snapshot(`chat-${TEST_RUN_LIMITS.owners + 4}`).owner).toBe(`chat-${TEST_RUN_LIMITS.owners + 4}`);
  });
});

describe('running one failed test again and the history', () => {
  it('narrows the last command to one failed test, refuses unknown positions and runners it cannot narrow', () => {
    const { dir, manager, spawned } = setup({ test: 'vitest run' });
    manager.start('c', dir);
    spawned[0]!.process.data(FAILING_TAP);
    spawned[0]!.process.exit(1);
    expect(manager.snapshot('c').report?.failures.map(f => f.name)).toEqual(['subtracts']);
    expect(() => manager.start('c', dir, undefined, { failure: 5 })).toThrow(/not in the last run/);
    const state = manager.start('c', dir, undefined, { failure: 0 });
    expect(spawned[1]!.request.command).toBe(`npm run test -- -t 'subtracts'`);
    expect(state.command?.name).toContain('subtracts');
    spawned[1]!.process.data('ok 1 - subtracts\n1..1\n');
    spawned[1]!.process.exit(0);
    expect(manager.snapshot('c').status).toBe('passed');

    const other = setup({ test: 'make check' });
    other.manager.start('c', other.dir);
    other.spawned[0]!.process.data(FAILING_TAP);
    other.spawned[0]!.process.exit(1);
    expect(() => other.manager.start('c', other.dir, undefined, { failure: 0 })).toThrow(/cannot run one test/);
  });

  it('keeps the last finished runs, newest first and bounded, and forgets them with the chat', () => {
    const { dir, manager, spawned } = setup();
    for (let index = 0; index < TEST_RUN_LIMITS.history + 2; index += 1) {
      manager.start('c', dir);
      spawned[index]!.process.data(index % 2 ? FAILING_TAP : 'ok 1 - a\n1..1\n');
      spawned[index]!.process.exit(index % 2 ? 1 : 0);
    }
    const history = manager.snapshot('c').history;
    expect(history).toHaveLength(TEST_RUN_LIMITS.history);
    expect(history[0]).toMatchObject({ status: 'failed', failed: 1, passed: 1 });
    expect(history[1]).toMatchObject({ status: 'passed', failed: 0 });
    manager.closeOwner('c');
    expect(manager.snapshot('c').history).toEqual([]);
  });
});


describe('forgetting a chat while its tests run', () => {
  it('cancels the timer and does not bring the chat\'s history back when the process then exits', () => {
    const { dir, manager, spawned, timers } = setup();
    manager.start('c', dir);
    manager.closeOwner('c');
    expect(timers[0]!.cancelled).toBe(true);
    spawned[0]!.process.exit(null);
    expect(manager.snapshot('c').history).toEqual([]);
    expect(manager.snapshot('c').status).toBe('idle');
  });
});
