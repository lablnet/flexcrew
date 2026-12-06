/**
 * How fast Flex Pilot acts: a pause after each action that reaches the OS, so the user can follow
 * along (Deliberate) or not wait at all (Fast). Pacing changes only that pause: confirmations,
 * checks and takeover rules are the same at every pace. Pure, free of Node imports.
 */

export const PILOT_PACES = ['deliberate', 'balanced', 'fast'] as const;
export type PilotPace = (typeof PILOT_PACES)[number];

export const DEFAULT_PILOT_PACE: PilotPace = 'balanced';

const PAUSE_MS: Readonly<Record<PilotPace, number>> = { deliberate: 900, balanced: 250, fast: 0 };

export function isPilotPace(value: unknown): value is PilotPace {
  return typeof value === 'string' && (PILOT_PACES as readonly string[]).includes(value);
}

/** The pause after each action at `pace`. */
export function pacePauseMs(pace: PilotPace): number {
  return PAUSE_MS[pace];
}
