/**
 * What it takes to start a Flex Pilot run. Pure and free of Node imports:
 * the window uses it to explain a refusal before asking, and the host
 * applies the same check to what the window sends (which it never trusts).
 */

import { isPilotMode, modeNeedsDriveConsent, type PilotMode } from '../modes.js';
import { isPilotPace, type PilotPace } from '../pacing.js';
import { PILOT_NAME } from '../product.js';
import { MAX_REQUEST_CHARS } from './pilotSession.js';

/** Longest app name a run may be aimed at. */
export const MAX_APP_CHARS = 200;

export interface PilotStartRequest {
  task: string;
  mode: PilotMode;
  /** The app to work in; the whole screen when absent. */
  app?: string | null;
  /** The user's consent to drive the real pointer in `app` (Drive mode only). */
  driveConsent?: boolean;
  /** How fast it acts; Balanced when absent. */
  pace?: PilotPace;
}

/** Why a start request cannot run, or null. Every field may come from a window: each is checked. */
export function startRequestProblem(request: PilotStartRequest): string | null {
  if (typeof request !== 'object' || request === null) return 'invalid request';
  if (typeof request.task !== 'string' || !request.task.trim()) return `say what ${PILOT_NAME} should do`;
  if (request.task.length > MAX_REQUEST_CHARS) return `the task is longer than ${MAX_REQUEST_CHARS} characters`;
  if (!isPilotMode(request.mode)) return 'unknown mode';
  if (request.app !== undefined && request.app !== null && (typeof request.app !== 'string' || request.app.length > MAX_APP_CHARS)) return 'invalid app';
  if (request.pace !== undefined && !isPilotPace(request.pace)) return 'unknown pace';
  if (request.driveConsent !== undefined && typeof request.driveConsent !== 'boolean') return 'invalid consent';
  if (modeNeedsDriveConsent(request.mode) && request.driveConsent !== true) return 'Drive mode moves your pointer: allow it first';
  return null;
}
