import { describe, expect, it } from 'vitest';
import { createFlexPilotHost } from './flexPilotHost.js';

function fakeController() {
  const calls: unknown[][] = [];
  return {
    calls,
    controller: {
      view: () => null,
      start: (request: unknown) => {
        calls.push(['start', request]);
        return { started: true as const, id: 'run-1' };
      },
      stop: async () => {
        calls.push(['stop']);
      },
      answer: (id: string, approved: boolean) => {
        calls.push(['answer', id, approved]);
        return 'accepted' as const;
      },
      dispose: async () => {
        calls.push(['dispose']);
      },
    },
  };
}

describe('the Flex Pilot host', () => {
  it('passes on only the known fields of a start request', () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    host.start({ task: 'open mail', mode: 'background', app: 'Mail', driveConsent: false, owner: 'chat-1', limits: { maxTurns: 999 } });
    expect(fake.calls).toEqual([['start', { task: 'open mail', mode: 'background', app: 'Mail', driveConsent: false }]]);
  });

  it('refuses a request that is not an object', () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    for (const bad of [null, 'open mail', 7, ['open mail']]) expect(host.start(bad)).toEqual({ started: false, reason: 'invalid request' });
    expect(fake.calls).toEqual([]);
  });

  it('takes only a string id and a real boolean as an answer', () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    expect(host.answer('c-1', 'true')).toBe('invalid');
    expect(host.answer('c-1', 1)).toBe('invalid');
    expect(host.answer(7, true)).toBe('invalid');
    expect(host.answer('', true)).toBe('invalid');
    expect(host.answer('x'.repeat(129), true)).toBe('invalid');
    expect(fake.calls).toEqual([]);
    expect(host.answer('c-1', true)).toBe('accepted');
    expect(fake.calls).toEqual([['answer', 'c-1', true]]);
  });

  it('stops and disposes through the controller', async () => {
    const fake = fakeController();
    const host = createFlexPilotHost(fake.controller as never);
    await host.stop();
    await host.dispose();
    expect(fake.calls).toEqual([['stop'], ['dispose']]);
  });
});
