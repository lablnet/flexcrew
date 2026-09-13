import { describe, expect, it } from 'vitest';
import type { TestRunState } from '@flexcrew/core/services/testing/testRunManager.js';
import { planTestRun, registerTestRunHandlers, type TestRunChat } from './testRunHost.js';

const chat = (over: Partial<TestRunChat> = {}): TestRunChat => ({ sessionName: 'code-1', folder: '/p', isCode: true, remote: false, ...over });

describe('planTestRun', () => {
  it('runs in the open Code chat\'s folder', () => {
    expect(planTestRun(chat())).toEqual({ owner: 'code-1', cwd: '/p' });
  });
  it('says why it cannot: no chat, not Code, remote, no folder', () => {
    expect(() => planTestRun(null)).toThrow(/Open a chat/);
    expect(() => planTestRun(chat({ isCode: false }))).toThrow(/Code chats/);
    expect(() => planTestRun(chat({ remote: true }))).toThrow(/not connected/);
    expect(() => planTestRun(chat({ folder: null }))).toThrow(/folder/);
  });
});

describe('tests of a chat on another machine', () => {
  const connection = { id: 'm1', name: 'box', kind: 'ssh', host: 'h' } as never;
  it('plans the run on the machine, with the machine named', () => {
    expect(planTestRun(chat({ remote: true, connection, folder: '/srv/app' }))).toEqual({ owner: 'code-1', cwd: '/srv/app', connection });
  });

  it('reads the commands there, runs the chosen one through that machine\'s manager and never the local one', async () => {
    const handlers = new Map<string, (event: unknown, ...args: any[]) => any>();
    const started: unknown[] = [];
    const local: string[] = [];
    registerTestRunHandlers((channel, handler) => handlers.set(channel, handler), {
      manager: () => ({ subscribe: () => () => undefined, start: () => { local.push('start'); } }) as never,
      remote: {
        manager: () => ({ subscribe: () => () => undefined, startCommand: (...args: unknown[]) => { started.push(args); return { owner: 'code-1', status: 'running' }; } }) as never,
        commands: async () => ({ commands: [{ name: 'test', command: 'pnpm run test', source: 'package.json' as const, script: 'vitest run' }] }),
      },
      currentChat: () => chat({ remote: true, connection, folder: '/srv/app' }),
      send: () => undefined,
    });
    const offered = await handlers.get('tests:commands')!({});
    expect(offered.commands).toHaveLength(1);
    await handlers.get('tests:run')!({}, undefined, 2);
    expect(started).toEqual([['code-1', '/srv/app', { name: 'test', command: 'pnpm run test', script: 'vitest run' }, { failure: 2 }]]);
    expect(local).toEqual([]);
    await expect(handlers.get('tests:run')!({}, 'nope')).rejects.toThrow(/No test named/);
  });
});

describe('test run handlers', () => {
  function setup(current: TestRunChat | null) {
    const handlers = new Map<string, (event: unknown, ...args: any[]) => any>();
    const started: Array<[string, string, string | undefined]> = [];
    const stopped: string[] = [];
    const listeners: Array<(state: TestRunState) => void> = [];
    const sent: unknown[] = [];
    const state = (owner: string): TestRunState => ({ owner, status: 'running', report: null, tail: '' });
    registerTestRunHandlers((channel, handler) => handlers.set(channel, handler), {
      manager: () => ({
        subscribe: (listener: (s: TestRunState) => void) => { listeners.push(listener); return () => undefined; },
        commands: (cwd: string) => ({ commands: [{ name: 'test', command: 'npm test', source: 'package.json' as const }], cwd }),
        snapshot: (owner: string) => state(owner),
        start: (owner: string, cwd: string, name?: string) => { started.push([owner, cwd, name]); return state(owner); },
        stop: (owner: string) => { stopped.push(owner); },
      }) as never,
      currentChat: () => current,
      send: (_channel, payload) => sent.push(payload),
    });
    const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
    return { call, started, stopped, listeners, sent };
  }

  it('starts a named run for the open chat only, with a validated name', async () => {
    const { call, started } = setup(chat());
    await call('tests:run', 'unit');
    await call('tests:run', undefined);
    expect(started).toEqual([['code-1', '/p', 'unit'], ['code-1', '/p', undefined]]);
    await expect(call('tests:run', 5)).rejects.toThrow(/Invalid test name/);
    await expect(call('tests:run', undefined, -1)).rejects.toThrow(/Invalid failed test/);
    await expect(call('tests:run', undefined, 'x')).rejects.toThrow(/Invalid failed test/);
    await expect(call('tests:run', 'x'.repeat(201))).rejects.toThrow(/Invalid test name/);
  });

  it('refuses to run in a chat that cannot, and offers no commands there', async () => {
    const remote = setup(chat({ remote: true }));
    await expect(remote.call('tests:run')).rejects.toThrow(/another machine/);
    expect(await remote.call('tests:commands')).toEqual({ commands: [] });
    expect(remote.started).toEqual([]);
    expect(await setup(null).call('tests:commands')).toEqual({ commands: [] });
  });

  it('stops only the open chat\'s run and forwards events from the manager', () => {
    const { call, stopped, listeners, sent } = setup(chat());
    call('tests:stop');
    expect(stopped).toEqual(['code-1']);
    expect(() => setup(null).call('tests:stop')).toThrow(/Open a chat/);
    listeners[0]({ owner: 'code-1', status: 'passed', report: null, tail: '' });
    expect(sent).toHaveLength(1);
  });
});
