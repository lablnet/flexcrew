import { useEffect, useState } from 'react';
import { countdownLeft, type FlexPilotQuestion } from '../lib/flexPilot.js';

/** How often the countdown redraws while it runs. */
const TICK_MS = 200;

/**
 * What is left of a question's countdown, redrawn while it runs; null for a question without one.
 * A held question does not tick.
 */
export function useCountdown(question: FlexPilotQuestion): { seconds: number; fraction: number } | null {
  const [now, setNow] = useState(() => Date.now());
  const ticking = question.countdownMs !== undefined && !question.held;
  useEffect(() => {
    setNow(Date.now());
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, [ticking, question.expiresAt]);
  return countdownLeft(question, now);
}
