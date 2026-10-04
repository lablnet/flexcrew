import { IDLE_CLOCK, leaveClock, nextClock, type TurnClock } from './turnTimer.js';

/**
 * One clock per chat, kept outside React so switching chats (which remounts the transcript)
 * neither resets a running turn nor loses the last turn's duration. Bounded, so a long session
 * cannot grow it without limit: the chat seen longest ago goes first.
 */
export interface TurnClockStore {
  /** The clock after `processing` is seen at `now`. Seeing the same thing again changes nothing. */
  observe(key: string, processing: boolean, now: number): TurnClock;
  /** The chat is no longer on screen (see `leaveClock`). */
  leave(key: string): void;
  /** Move a clock to another key (a chat that gets its real id mid-turn). */
  rekey(from: string, to: string): void;
  /** Drop a chat's clock (the chat was deleted). */
  forget(key: string): void;
  clear(): void;
}

export const MAX_TURN_CLOCKS = 200;

export function createTurnClockStore(limit = MAX_TURN_CLOCKS): TurnClockStore {
  const clocks = new Map<string, TurnClock>();
  const put = (key: string, clock: TurnClock): TurnClock => {
    // Re-inserting moves the chat to the newest end of the Map.
    clocks.delete(key);
    clocks.set(key, clock);
    while (clocks.size > limit) clocks.delete(clocks.keys().next().value as string);
    return clock;
  };
  return {
    observe: (key, processing, now) => put(key, nextClock(clocks.get(key) ?? IDLE_CLOCK, processing, now)),
    leave: (key) => {
      const clock = clocks.get(key);
      if (clock) clocks.set(key, leaveClock(clock));
    },
    rekey: (from, to) => {
      const clock = clocks.get(from);
      if (!clock || from === to) return;
      clocks.delete(from);
      put(to, clock);
    },
    forget: (key) => { clocks.delete(key); },
    clear: () => clocks.clear(),
  };
}
