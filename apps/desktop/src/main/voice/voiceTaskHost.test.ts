import { describe, expect, it } from 'vitest';
import { createVoiceTaskHost, type VoiceTaskHostDeps } from './voiceTaskHost.js';

function setup(over: Partial<VoiceTaskHostDeps> = {}) {
  const steps: string[] = [];
  const deps: VoiceTaskHostDeps = {
    current: () => ({ name: 'call-chat', mode: 'build', remote: false }),
    atCap: () => false,
    newChatName: mode => `new-${mode}`,
    createChat: async (mode, name) => { steps.push(`create ${mode} ${name}`); },
    startTurn: async text => { steps.push(`start ${text}`); return true; },
    openChat: async name => { steps.push(`open ${name}`); },
    working: () => true,
    markFinished: name => { steps.push(`finished ${name}`); },
    ...over,
  };
  return { host: createVoiceTaskHost(deps), steps };
}

describe('voice task in a new chat', () => {
  it('creates the chat, starts the turn there, then returns to the call chat', async () => {
    const { host, steps } = setup();
    const result = await host.startInNewChat('fix the tests');
    expect(result).toMatchObject({ ok: true });
    expect(steps).toEqual(['create build new-build', 'start fix the tests', 'open call-chat']);
  });

  it('reports a task that already ended as finished before going back', async () => {
    const { host, steps } = setup({ working: () => false });
    await host.startInNewChat('quick');
    expect(steps).toEqual(['create build new-build', 'start quick', 'open call-chat', 'finished new-build']);
  });

  it('refuses without touching any chat when the rules say no', async () => {
    for (const [facts, reason] of [
      [{ atCap: () => true }, /Too many/],
      [{ current: () => ({ name: 'x', mode: 'design', remote: false }) }, /Code, Cowork or Chat/],
      [{ current: () => ({ name: 'x', mode: 'build', remote: true }) }, /another machine/],
      [{ current: () => null }, /not ready/],
    ] as const) {
      const { host, steps } = setup(facts);
      const result = await host.startInNewChat('task');
      expect(result).toMatchObject({ ok: false });
      expect((result as { error: string }).error).toMatch(reason);
      expect(steps).toEqual([]);
    }
  });

  it('goes back to the call chat when the turn does not start or something throws', async () => {
    const notStarted = setup({ startTurn: async () => false });
    expect(await notStarted.host.startInNewChat('t')).toMatchObject({ ok: false });
    expect(notStarted.steps.at(-1)).toBe('open call-chat');
    const thrown = setup({ createChat: async () => { throw new Error('no folder'); } });
    expect(await thrown.host.startInNewChat('t')).toEqual({ ok: false, error: 'no folder' });
    expect(thrown.steps).toEqual(['open call-chat']);
  });

  it('still reports success when going back fails', async () => {
    const { host } = setup({ openChat: async () => { throw new Error('gone'); } });
    expect(await host.startInNewChat('t')).toMatchObject({ ok: true });
  });
});
