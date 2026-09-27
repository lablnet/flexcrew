import { useEffect, useState } from 'react';
import { IDLE_CLOCK, leaveClock, nextClock, turnTimerText, type TurnClock } from '../lib/turnTimer.js';

/**
 * One clock per chat, kept outside React so switching chats (which remounts the transcript)
 * neither resets a running turn nor loses the last turn's duration. Hosts key it by their chat
 * identity; the default key serves a host with a single chat.
 */
const clocks = new Map<string, TurnClock>();
const MAX_CLOCKS = 200;

function store(key: string, next: TurnClock): TurnClock {
  clocks.delete(key);
  clocks.set(key, next);
  // Oldest chats first in the Map; a long session cannot grow it without bound.
  while (clocks.size > MAX_CLOCKS) clocks.delete(clocks.keys().next().value as string);
  return next;
}

function observe(key: string, processing: boolean, now: number): TurnClock {
  return store(key, nextClock(clocks.get(key) ?? IDLE_CLOCK, processing, now));
}

/**
 * Elapsed time of the agent's current turn, ticking once a second while it runs, and how long
 * the last turn took once it has finished. Returns null when there is nothing to show.
 */
export function useTurnTimer(processing: boolean, key = 'default') {
  // The state only drives the once-a-second re-render; each render reads the real time, so a
  // view reused for another chat never starts that chat's clock at a stale moment.
  const [, setTick] = useState(0);
  const now = Date.now();
  const clock = observe(key, processing, now);

  // When this view stops showing the chat, a turn that ends meanwhile has no exact end time.
  useEffect(() => () => {
    const clock = clocks.get(key);
    if (clock) clocks.set(key, leaveClock(clock));
  }, [key]);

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
  const clock = clocks.get(from);
  if (!clock || from === to) return;
  clocks.delete(from);
  clocks.set(to, clock);
}

/** Forget every clock (tests). */
export function resetTurnTimers(): void {
  clocks.clear();
}
