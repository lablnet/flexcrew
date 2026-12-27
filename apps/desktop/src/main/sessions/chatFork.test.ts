import { describe, expect, it } from 'vitest';
import { AIMessage, HumanMessage } from '@flexcrew/core';
import { conversationUpTo, createChatForker, type ChatForkDeps, type ForkSource } from './chatFork.js';

const conversation = () => [
  new HumanMessage({ id: 'h1', content: 'Review the project' }),
  new AIMessage({ id: 'a1', content: 'It is a monorepo.' }),
  new HumanMessage({ id: 'h2', content: 'Now the API' }),
  new AIMessage({ id: 'a2', content: 'The API has three routes.' }),
];

describe('conversationUpTo', () => {
  it('copies everything before your next message, or the whole chat without one', () => {
    expect(conversationUpTo(conversation(), 'h2')!.map(m => m.id)).toEqual(['h1', 'a1']);
    expect(conversationUpTo(conversation())!.map(m => m.id)).toEqual(['h1', 'a1', 'h2', 'a2']);
  });

  it('refuses an id that is not one of your messages in this chat', () => {
    expect(conversationUpTo(conversation(), 'a1')).toBeNull();
    expect(conversationUpTo(conversation(), 'missing')).toBeNull();
  });
});

function setup(source: Partial<ForkSource> | null = {}) {
  const calls: string[] = [];
  let seeded: unknown[] = [];
  const deps: ChatForkDeps = {
    open: () => (source ? { sessionName: 'code-1', mode: 'build', processing: false, messages: conversation(), ...source } : null),
    newChatName: mode => `${mode}-fork`,
    createChat: async (mode, name) => { calls.push(`create ${mode} ${name}`); },
    seedOpenChat: async messages => { seeded = messages; calls.push(`seed ${messages.length}`); },
    recordFork: (parent, child) => { calls.push(`fork ${parent} -> ${child}`); },
    setTitle: async (name, title) => { calls.push(`title ${name} ${title}`); },
    titleOf: async () => 'Review',
  };
  return { forker: createChatForker(deps), calls, seeded: () => seeded };
}

describe('createChatForker', () => {
  it('opens a new chat with the conversation up to the reply and lists it under the original', async () => {
    const { forker, calls, seeded } = setup();
    expect(await forker.fork('code-1', 'h2')).toEqual({ ok: true, sessionName: 'build-fork' });
    expect(calls).toEqual(['create build build-fork', 'seed 2', 'fork code-1 -> build-fork', 'title build-fork Review (fork)']);
    expect(seeded()).toHaveLength(2);
  });

  it('refuses another chat, a working chat, a chat on another machine and an unknown cut', async () => {
    expect(await setup().forker.fork('other')).toMatchObject({ ok: false });
    expect(await setup({ processing: true }).forker.fork('code-1')).toEqual({ ok: false, error: 'Wait for the reply to finish, then fork.' });
    expect(await setup({ remote: true }).forker.fork('code-1')).toMatchObject({ ok: false });
    expect(await setup().forker.fork('code-1', 'a1')).toEqual({ ok: false, error: 'That reply is no longer in this chat.' });
    expect(await setup(null).forker.fork('code-1')).toMatchObject({ ok: false });
  });

  it('never copies an incognito chat into a saved one', async () => {
    const { forker, calls } = setup({ incognito: true });
    expect(await forker.fork('code-1', 'h2')).toEqual({ ok: false, error: 'An incognito chat cannot be forked: the new chat would be saved.' });
    expect(calls).toEqual([]);
  });

  it('creates nothing when the cut leaves nothing to copy', async () => {
    const { forker, calls } = setup();
    expect(await forker.fork('code-1', 'h1')).toEqual({ ok: false, error: 'There is nothing to fork yet.' });
    expect(calls).toEqual([]);
  });
});
