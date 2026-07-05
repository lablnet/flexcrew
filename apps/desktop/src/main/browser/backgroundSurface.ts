/**
 * How the window that holds out-of-view pages is presented. Pure rules, no Electron: the parking
 * window applies the resulting mode.
 *
 * - `hidden`: not on screen at all (the default; nothing is visible and nothing takes focus).
 * - `exposed`: on screen but effectively invisible (1% opacity, click-through, never focused) while
 *   a command runs. A page in a truly hidden window is not painted, so screenshots would be empty
 *   or stale and animation-driven pages would stall.
 *
 * A page the user wants to see is not handled here: it moves into the browser pane.
 */
export type SurfaceMode = 'hidden' | 'exposed';

export interface SurfaceState {
  /** Commands currently running on parked pages. */
  running: number;
}

export const INITIAL_SURFACE: SurfaceState = { running: 0 };

export function surfaceMode(state: SurfaceState): SurfaceMode {
  return state.running > 0 ? 'exposed' : 'hidden';
}

export function commandStarted(state: SurfaceState): SurfaceState {
  return { running: state.running + 1 };
}

export function commandFinished(state: SurfaceState): SurfaceState {
  return { running: Math.max(0, state.running - 1) };
}
