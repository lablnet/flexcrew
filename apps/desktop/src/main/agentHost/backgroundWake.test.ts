import { describe, expect, it } from 'vitest';
import { BACKGROUND_WORK_LIMITS, type FinishedWork } from '@flexcrew/core/services/agent/backgroundWork.js';
import { createBackgroundWake } from './backgroundWake.js';

const work = (id: string): FinishedWork => ({ id, kind: 'specialist', title: id, outcome: 'finished', text: 'report', at: '2026-01-01T00:00:00.000Z' });

function setup(options: { accept?: boolean; canStart?: boolean } = {}) {
  const limits = { canStart: options.canStart ?? true };
  const host = { busy: false, processing() { return this.busy; } };
  const pending = new Map<string, FinishedWork[]>();
  const sent: string[] = [];
  const settled: unknown[] = [];
  let hasHost = true;
  const wake = createBackgroundWake({
    findHost: () => (hasHost ? host : undefined),
    canStart: () => limits.canStart,
    send: async (_host, text) => { sent.push(text); return options.accept ?? true; },
    settle: (settledHost) => { settled.push(settledHost); },
    pending: (owner) => pending.get(owner) ?? [],
    take: (owner) => { const items = pending.get(owner) ?? []; pending.set(owner, []); return items; },
    restore: (owner, items) => pending.set(owner, [...items, ...(pending.get(owner) ?? [])]),
    message: (items) => items.map((item) => item.id).join('+'),
  });
  const finish = (owner: string, id: string) => pending.set(owner, [...(pending.get(owner) ?? []), work(id)]);
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { wake, host, pending, sent, settled, finish, flush, limits, dropHost: () => { hasHost = false; } };
}

describe('waking a chat for finished background work', () => {
  it('starts one turn with everything that finished', async () => {
    const t = setup();
    t.finish('code-1', 'a');
    t.finish('code-1', 'b');
    t.wake.check('code-1');
    expect(t.wake.holdsHost('code-1')).toBe(true);
    await t.flush();
    expect(t.sent).toEqual(['a+b']);
    expect(t.pending.get('code-1')).toEqual([]);
    expect(t.wake.holdsHost('code-1')).toBe(false);
  });

  it('waits while the chat works and tells it when the turn ends', async () => {
    const t = setup();
    t.host.busy = true;
    t.finish('code-1', 'a');
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual([]);
    expect(t.settled).toEqual([]);
    t.host.busy = false;
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual(['a']);
  });

  it('releases the host when there is nothing to tell', async () => {
    const t = setup();
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual([]);
    expect(t.settled).toEqual([t.host]);
  });

  it('keeps the reports when the turn is refused', async () => {
    const t = setup({ accept: false });
    t.finish('code-1', 'a');
    t.wake.check('code-1');
    await t.flush();
    expect(t.pending.get('code-1')?.map((item) => item.id)).toEqual(['a']);
    expect(t.settled).toEqual([t.host]);
  });

  it('at the cap on working chats keeps the host and the reports, and wakes when a slot frees', async () => {
    const t = setup({ canStart: false });
    t.finish('code-1', 'a');
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual([]);
    expect(t.pending.get('code-1')).toHaveLength(1);
    // The host is not released while its wake waits for a slot.
    expect(t.settled).toEqual([]);
    expect(t.wake.holdsHost('code-1')).toBe(true);

    t.limits.canStart = true;
    t.wake.retryWaiting();
    await t.flush();
    expect(t.sent).toEqual(['a']);
    expect(t.wake.holdsHost('code-1')).toBe(false);
  });

  it('does not count a refused turn toward the limit of turns in a row', async () => {
    const t = setup({ accept: false });
    for (let index = 0; index < BACKGROUND_WORK_LIMITS.wakesInARow + 3; index++) {
      t.finish('code-1', `w${index}`);
      t.wake.check('code-1');
      await t.flush();
    }
    // Every attempt was made: none of them used up the allowance.
    expect(t.sent).toHaveLength(BACKGROUND_WORK_LIMITS.wakesInARow + 3);
  });

  it('after Stop starts nothing until the user writes', async () => {
    const t = setup();
    t.wake.hold('code-1');
    t.finish('code-1', 'a');
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual([]);
    expect(t.wake.holdsHost('code-1')).toBe(false);
    t.wake.userWrote('code-1');
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual(['a']);
  });

  it('stops starting turns by itself after the limit, until the user writes', async () => {
    const t = setup();
    for (let index = 0; index < BACKGROUND_WORK_LIMITS.wakesInARow + 2; index++) {
      t.finish('code-1', `w${index}`);
      t.wake.check('code-1');
      await t.flush();
    }
    expect(t.sent).toHaveLength(BACKGROUND_WORK_LIMITS.wakesInARow);
    expect(t.pending.get('code-1')).toHaveLength(2);

    t.wake.userWrote('code-1');
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent.at(-1)).toBe(`w${BACKGROUND_WORK_LIMITS.wakesInARow}+w${BACKGROUND_WORK_LIMITS.wakesInARow + 1}`);
  });

  it('leaves the work pending for a chat without a live host', async () => {
    const t = setup();
    t.dropHost();
    t.finish('code-1', 'a');
    t.wake.check('code-1');
    await t.flush();
    expect(t.sent).toEqual([]);
    expect(t.pending.get('code-1')).toHaveLength(1);
  });
});
