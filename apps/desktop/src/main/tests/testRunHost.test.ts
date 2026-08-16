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
    expect(() => planTestRun(chat({ remote: true }))).toThrow(/another machine/);
    expect(() => planTestRun(chat({ folder: null }))).toThrow(/folder/);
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

  it('starts a named run for the open chat only, with a validated name', () => {
    const { call, started } = setup(chat());
    call('tests:run', 'unit');
    call('tests:run', undefined);
    expect(started).toEqual([['code-1', '/p', 'unit'], ['code-1', '/p', undefined]]);
    expect(() => call('tests:run', 5)).toThrow(/Invalid test name/);
    expect(() => call('tests:run', undefined, -1)).toThrow(/Invalid failed test/);
    expect(() => call('tests:run', undefined, 'x')).toThrow(/Invalid failed test/);
    expect(() => call('tests:run', 'x'.repeat(201))).toThrow(/Invalid test name/);
  });

  it('refuses to run in a chat that cannot, and offers no commands there', () => {
    const remote = setup(chat({ remote: true }));
    expect(() => remote.call('tests:run')).toThrow(/another machine/);
    expect(remote.call('tests:commands')).toEqual({ commands: [] });
    expect(remote.started).toEqual([]);
    expect(setup(null).call('tests:commands')).toEqual({ commands: [] });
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
