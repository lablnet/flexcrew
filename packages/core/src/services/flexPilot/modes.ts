/**
 * Flex Pilot execution modes.
 *
 * The four modes and their meanings are a wire contract shared with
 * reference-compatible clients (`x-modes` in the v1 protocol), so the names are
 * exact and must not be merged into a convenience "Act" mode:
 *
 * - `dry-run`: plan and show every action, post no OS input at all.
 * - `background`: act inside the target app while the user's pointer and
 *   frontmost app stay where they are.
 * - `drive`: use the real pointer and keyboard; needs explicit consent.
 * - `guide`: explain, point and draw; never act.
 *
 * Execution mode is separate from a chat's permission mode and from the focus
 * strategy. The model never chooses it: the host sets it on the session.
 */

import type { PilotVerb } from './grammar/types.js';
import { GUIDE_VERBS } from './grammar/verbs.js';

export const PILOT_MODES = ['dry-run', 'background', 'drive', 'guide'] as const;

export type PilotMode = (typeof PILOT_MODES)[number];

/** Default for the protocol and the command line: nothing is posted. */
export const DEFAULT_PROTOCOL_MODE: PilotMode = 'dry-run';

/** Default the desktop app selects once Flex Pilot is enabled. */
export const DEFAULT_APP_MODE: PilotMode = 'background';

/** True for a known mode name; use before trusting a mode from any input. */
export function isPilotMode(value: unknown): value is PilotMode {
  return typeof value === 'string' && (PILOT_MODES as readonly string[]).includes(value);
}

/** Modes that may post OS input (mouse, keyboard, accessibility actions). */
export function modePostsInput(mode: PilotMode): boolean {
  return mode === 'background' || mode === 'drive';
}

/** Drive moves the user's real pointer, so it needs a separate consent. */
export function modeNeedsDriveConsent(mode: PilotMode): boolean {
  return mode === 'drive';
}

/** Refusal sent back when Guide mode receives a command that would act. */
export const GUIDE_REFUSAL = 'guide_mode: Guide never acts';

/**
 * Null when `mode` lets `verb` through, otherwise the refusal. Dry-run lets
 * every verb be planned and shown; it is the executor that posts nothing.
 * Guide lets through only the verbs listed in `GUIDE_VERBS`, so a verb added
 * later is refused until it is deliberately listed.
 */
export function modeRefusal(mode: PilotMode, verb: PilotVerb): string | null {
  return mode === 'guide' && !GUIDE_VERBS.has(verb) ? GUIDE_REFUSAL : null;
}
