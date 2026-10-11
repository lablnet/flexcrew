import { describe, expect, it } from 'vitest';
import { createNestedSessionHost, type NestedSessionHostDeps } from './nestedSessionHost.js';

function setup(overrides: Partial<NestedSessionHostDeps> = {}) {
  const log: string[] = [];
  const notes: Array<{ parent: string; fromSession: string; fromTitle: string; text: string }> = [];
  let open = { name: 'code-1', mode: 'build', remote: false };
  let n = 1;
  const deps: NestedSessionHostDeps = {
    open: () => open,
    isNested: () => false,
    atCap: () => false,
    newChatName: () => `code-${++n}`,
    createChat: async (mode, name) => { log.push(`create ${mode} ${name}`); open = { name, mode, remote: false }; },
    canUseWorktree: () => true,
    enableWorktree: async () => { log.push(`worktree ${open.name}`); },
    copyConversation: async from => { log.push(`copy ${from} into ${open.name}`); },
    startTurn: async text => { log.push(`turn ${open.name}: ${text}`); return true; },
    openChat: async name => { log.push(`open ${name}`); open = { name, mode: 'build', remote: false }; },
    working: () => true,
    markFinished: name => { log.push(`finished ${name}`); },
    recordNested: (parent, child) => { log.push(`nested ${child} under ${parent}`); },
    forgetChat: name => { log.push(`forget ${name}`); },
    setTitle: async (name, title) => { log.push(`title ${name}: ${title}`); },
    lastReply: async () => 'All done.',
    leaveNote: (parent, note) => { notes.push({ parent, ...note }); },
    ...overrides,
  };
  return { host: createNestedSessionHost(deps), log, notes };
}

const request = { title: 'Fix login', prompt: 'Fix it.', worktree: true };

describe('nested session host', () => {
  it('creates, links, gives a worktree, starts the turn and reopens the starting chat', async () => {
    const { host, log } = setup();
    expect(await host.starter.start('code-1', request)).toEqual({ status: 'started', sessionName: 'code-2', title: 'Fix login', worktree: true });
    expect(log).toEqual([
      'create build code-2', 'nested code-2 under code-1', 'worktree code-2', 'turn code-2: Fix it.', 'title code-2: Fix login', 'open code-1',
    ]);
  });

  it('gives the new chat a copy of the conversation before its first turn, only when the agent asked for it', async () => {
    const { host, log } = setup();
    await host.starter.start('code-1', { ...request, worktree: false, inheritConversation: true });
    expect(log).toEqual(['create build code-2', 'nested code-2 under code-1', 'copy code-1 into code-2', 'turn code-2: Fix it.', 'title code-2: Fix login', 'open code-1']);
    const plain = setup();
    await plain.host.starter.start('code-1', { ...request, worktree: false });
    expect(plain.log.some(line => line.startsWith('copy'))).toBe(false);
  });

  it('starts nothing, and reopens the starting chat, when the conversation cannot be copied', async () => {
    const { host, log } = setup({ copyConversation: async () => { throw new Error('The new chat is not ready.'); } });
    expect(await host.starter.start('code-1', { ...request, inheritConversation: true })).toEqual({ status: 'refused', reason: 'The new chat is not ready.' });
    expect(log.some(line => line.startsWith('turn'))).toBe(false);
    expect(log.at(-1)).toBe('open code-1');
  });

  it('works without a worktree when the folder has no Git, or none was asked for', async () => {
    const noGit = setup({ canUseWorktree: () => false });
    expect(await noGit.host.starter.start('code-1', request)).toMatchObject({ status: 'started', worktree: false });
    expect(noGit.log.some(line => line.startsWith('worktree'))).toBe(false);
    const plain = setup();
    expect(await plain.host.starter.start('code-1', { ...request, worktree: false })).toMatchObject({ worktree: false });
    expect(plain.log.some(line => line.startsWith('worktree'))).toBe(false);
  });

  it('refuses without creating anything when the rules say no', async () => {
    for (const overrides of [{ atCap: () => true }, { isNested: () => true }, { open: () => null }, { open: () => ({ name: 'code-9', mode: 'build', remote: false }) }] as Array<Partial<NestedSessionHostDeps>>) {
      const { host, log } = setup(overrides);
      expect(host.starter.refusal('code-1')).toBeTruthy();
      expect(await host.starter.start('code-1', request)).toMatchObject({ status: 'refused' });
      expect(log).toEqual([]);
    }
  });

  it('reopens the starting chat when the turn does not start or a step fails', async () => {
    const notStarted = setup({ startTurn: async () => false });
    expect(await notStarted.host.starter.start('code-1', request)).toMatchObject({ status: 'refused' });
    expect(notStarted.log.slice(-2)).toEqual(['forget code-2', 'open code-1']);
    const failing = setup({ enableWorktree: async () => { throw new Error('no commits yet'); } });
    expect(await failing.host.starter.start('code-1', request)).toEqual({ status: 'refused', reason: 'no commits yet' });
    expect(failing.log.slice(-2)).toEqual(['forget code-2', 'open code-1']);
    // Nothing is reported for a chat that never ran.
    await failing.host.turnEnded('code-2');
    expect(failing.notes).toEqual([]);
  });

  it('marks a chat whose turn already ended as finished', async () => {
    const { host, log } = setup({ working: () => false });
    await host.starter.start('code-1', request);
    expect(log.slice(-2)).toEqual(['open code-1', 'finished code-2']);
  });

  it('starts two requests one after the other', async () => {
    const { host, log } = setup();
    const [a, b] = await Promise.all([host.starter.start('code-1', request), host.starter.start('code-1', { ...request, title: 'Second' })]);
    expect([a, b].map(result => result.status)).toEqual(['started', 'started']);
    const firstOpen = log.indexOf('open code-1');
    expect(log.indexOf('create build code-3')).toBeGreaterThan(firstOpen);
  });

  it('leaves the last reply of the first turn in the starting chat, once', async () => {
    const { host, notes } = setup();
    await host.starter.start('code-1', request);
    await host.turnEnded('code-1');
    expect(notes).toEqual([]);
    await host.turnEnded('code-2');
    await host.turnEnded('code-2');
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ parent: 'code-1', fromSession: 'code-2', fromTitle: 'Fix login' });
    expect(notes[0]!.text).toContain('All done.');
  });

  it('reports nothing for or to a deleted chat', async () => {
    const child = setup();
    await child.host.starter.start('code-1', request);
    child.host.forget('code-2');
    await child.host.turnEnded('code-2');
    expect(child.notes).toEqual([]);
    const parent = setup();
    await parent.host.starter.start('code-1', request);
    parent.host.forget('code-1');
    await parent.host.turnEnded('code-2');
    expect(parent.notes).toEqual([]);
  });

  it('a card click starts the open chat\'s task as a nested chat without asking again', async () => {
    const { host, log } = setup();
    expect(await host.startFromCard({ title: ' Fix  login ', prompt: 'Fix it.', worktree: false })).toEqual({ status: 'started', sessionName: 'code-2', title: 'Fix login' });
    expect(log).toContain('nested code-2 under code-1');
    expect(log.at(-1)).toBe('open code-1');
  });

  it('a card click creates nothing when the chat cannot have nested chats, and refuses bad card data', async () => {
    for (const overrides of [{ atCap: () => true }, { isNested: () => true }, { open: () => null }, { open: () => ({ name: 'chat-1', mode: 'chat', remote: false }) }] as Array<Partial<NestedSessionHostDeps>>) {
      const { host, log } = setup(overrides);
      expect(await host.startFromCard(request)).toEqual({ status: 'unavailable' });
      expect(log).toEqual([]);
    }
    const { host, log } = setup();
    for (const bad of [null, { title: 'T' }, { title: 'T', prompt: '/compact' }]) expect(await host.startFromCard(bad)).toMatchObject({ status: 'failed' });
    expect(log).toEqual([]);
    const failing = setup({ startTurn: async () => false });
    expect(await failing.host.startFromCard(request)).toMatchObject({ status: 'failed' });
  });
});
