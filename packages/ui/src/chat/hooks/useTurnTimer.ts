import { useEffect, useState } from 'react';
import { createTurnClockStore } from '../lib/turnClockStore.js';
import { turnTimerText } from '../lib/turnTimer.js';

/** The clocks of every chat this page has shown. Hosts key them by their chat identity. */
const clocks = createTurnClockStore();

/**
 * Elapsed time of the agent's current turn, ticking once a second while it runs, and how long
 * the last turn took once it has finished. Returns null when there is nothing to show. The
 * default key serves a host with a single chat.
 */
export function useTurnTimer(processing: boolean, key = 'default') {
  // The state only drives the once-a-second re-render; each render reads the real time, so a
  // view reused for another chat never starts that chat's clock at a stale moment.
  const [, setTick] = useState(0);
  const now = Date.now();
  // Seen while rendering on purpose: the turn's start and end are the moments the view first shows
  // them, with no frame in between that still draws the old state. `observe` changes nothing when
  // it sees the same thing again, so a repeated or discarded render is harmless.
  const clock = clocks.observe(key, processing, now);

  // When this view stops showing the chat, a turn that ends meanwhile has no exact end time.
  useEffect(() => () => clocks.leave(key), [key]);

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [processing, key]);

  return turnTimerText(clock, now);
}

/**
 * Moves a chat's clock to a new key, for a host whose chat gets its real id mid-turn (a new
 * web chat), so the first turn keeps counting instead of starting over.
 */
export function rekeyTurnTimer(from: string, to: string): void {
  clocks.rekey(from, to);
}

/** Forget a chat's clock (the chat was deleted). */
export function forgetTurnTimer(key: string): void {
  clocks.forget(key);
}

/** Forget every clock (tests). */
export function resetTurnTimers(): void {
  clocks.clear();
}
