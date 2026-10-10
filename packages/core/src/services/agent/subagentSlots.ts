/**
 * Bounds how many subagents of one chat work at the same time.
 *
 * A model may ask for many subagents in one message. Each is a full agent making its own model
 * calls, so an unbounded fan-out would multiply spend and hit provider rate limits at once. Calls
 * over the limit wait in order for a free slot instead of failing, so the model needs no retry.
 */
import { MAX_PARALLEL_SUBAGENTS } from '../../agent/delegableRoles.js';

/** Gives a slot back. Safe to call more than once. */
export type ReleaseSlot = () => void;

interface Waiter {
  grant: (release: ReleaseSlot) => void;
}

/** A first-come, first-served pool of `limit` slots. */
export class SlotPool {
  private inUse = 0;
  private readonly waiting: Waiter[] = [];

  constructor(private readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 1) throw new Error('A slot pool needs a limit of at least 1.');
  }

  /** Whether nothing holds or waits for a slot. */
  get idle(): boolean {
    return this.inUse === 0 && this.waiting.length === 0;
  }

  /**
   * Wait for a slot.
   *
   * @param signal Stops the wait; the promise then rejects with `Interrupted` and no slot is taken
   * @returns The function that gives the slot back
   */
  acquire(signal?: AbortSignal): Promise<ReleaseSlot> {
    if (signal?.aborted) return Promise.reject(new Error('Interrupted'));
    if (this.inUse < this.limit) {
      this.inUse++;
      return Promise.resolve(this.releaser());
    }
    return new Promise<ReleaseSlot>((resolve, reject) => {
      const waiter: Waiter = {
        grant: (release) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(release);
        },
      };
      const onAbort = () => {
        const index = this.waiting.indexOf(waiter);
        if (index >= 0) this.waiting.splice(index, 1);
        reject(new Error('Interrupted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiting.push(waiter);
    });
  }

  private releaser(): ReleaseSlot {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.shift();
      // Hand the slot straight to the next waiter so the count never dips below what is in use.
      if (next) next.grant(this.releaser());
      else this.inUse--;
    };
  }
}

const pools = new Map<string, SlotPool>();

/**
 * Wait for one of the chat's subagent slots.
 *
 * @param owner The chat the subagent works for
 * @param signal The turn's stop signal
 * @returns The function that gives the slot back
 */
export async function acquireSubagentSlot(owner: string, signal?: AbortSignal): Promise<ReleaseSlot> {
  let pool = pools.get(owner);
  if (!pool) {
    pool = new SlotPool(MAX_PARALLEL_SUBAGENTS);
    pools.set(owner, pool);
  }
  const owned = pool;
  const forget = () => {
    if (owned.idle && pools.get(owner) === owned) pools.delete(owner);
  };
  try {
    const release = await owned.acquire(signal);
    return () => {
      release();
      forget();
    };
  } catch (error) {
    forget();
    throw error;
  }
}
