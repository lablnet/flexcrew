/**
 * When the desktop service pauses a Flex Pilot run's control (the emergency shortcut, the user
 * taking over the mouse or keyboard, a password field coming into focus, the HUD's pause), the
 * run ends: it must not take the desktop back on its next step. Pure; the host feeds it states.
 */

import type { DesktopControlState } from '../../../types/desktopControl.js';
import { PILOT_NAME } from '../product.js';

const REASONS: Readonly<Record<NonNullable<DesktopControlState['pauseReason']>, string>> = {
  emergency_stop: 'stopped with the emergency stop shortcut',
  manual: 'stopped because you took over the mouse or keyboard',
  interrupted: 'stopped because it was interrupted',
  secure_field: 'stopped because a password field came into focus',
  error: 'stopped because desktop control failed',
};

/** Why run `owner` must end for this desktop state, or null when it goes on. */
export function pilotInterruptReason(state: Pick<DesktopControlState, 'paused' | 'pauseReason' | 'sessionName'>, owner: string): string | null {
  if (!state.paused || state.sessionName !== owner) return null;
  return `${PILOT_NAME} ${REASONS[state.pauseReason ?? 'manual'] ?? REASONS.manual}`;
}
