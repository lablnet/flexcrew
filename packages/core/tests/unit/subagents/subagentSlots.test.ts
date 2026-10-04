import { describe, expect, it } from 'vitest';
import { SlotPool, acquireSubagentSlot } from '../../../src/services/agent/subagentSlots.js';
import { MAX_PARALLEL_SUBAGENTS } from '../../../src/agent/delegableRoles.js';

/** Resolves to 'pending' when the promise has not settled after the current microtasks. */
async function stateOf(promise: Promise<unknown>): Promise<'settled' | 'pending'> {
  return Promise.race([promise.then(() => 'settled' as const, () => 'settled' as const), Promise.resolve().then(() => Promise.resolve()).then(() => 'pending' as const)]);
}

describe('SlotPool', () => {
  it('rejects a limit below one', () => {
    expect(() => new SlotPool(0)).toThrow();
  });

  it('grants up to the limit and makes the rest wait in order', async () => {
    const pool = new SlotPool(2);
    const first = await pool.acquire();
    await pool.acquire();
    const order: string[] = [];
    const third = pool.acquire().then((release) => { order.push('third'); return release; });
    const fourth = pool.acquire().then((release) => { order.push('fourth'); return release; });
    expect(await stateOf(third)).toBe('pending');

    first();
    const releaseThird = await third;
    expect(order).toEqual(['third']);
    expect(await stateOf(fourth)).toBe('pending');

    releaseThird();
    await fourth;
    expect(order).toEqual(['third', 'fourth']);
  });

  it('ignores a second release of the same slot', async () => {
    const pool = new SlotPool(1);
    const release = await pool.acquire();
    release();
    release();
    await pool.acquire();
    // A double release must not have freed a second slot.
    expect(await stateOf(pool.acquire())).toBe('pending');
  });

  it('stops waiting when the turn is stopped and takes no slot', async () => {
    const pool = new SlotPool(1);
    const release = await pool.acquire();
    const stop = new AbortController();
    const waiting = pool.acquire(stop.signal);
    stop.abort();
    await expect(waiting).rejects.toThrow('Interrupted');
    release();
    expect(pool.idle).toBe(true);
  });

  it('refuses at once when already stopped', async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(new SlotPool(1).acquire(stop.signal)).rejects.toThrow('Interrupted');
  });
});

describe('acquireSubagentSlot', () => {
  it('limits each chat on its own', async () => {
    const held = await Promise.all(Array.from({ length: MAX_PARALLEL_SUBAGENTS }, () => acquireSubagentSlot('chat-a')));
    const extra = acquireSubagentSlot('chat-a');
    expect(await stateOf(extra)).toBe('pending');
    // Another chat is not held up by chat-a being full.
    const other = await acquireSubagentSlot('chat-b');
    other();
    held[0]();
    (await extra)();
    held.slice(1).forEach((release) => release());
  });
});
