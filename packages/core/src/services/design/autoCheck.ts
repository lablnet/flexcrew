/**
 * The automatic design check (opt-in): after a turn that changed files in a project that has a
 * design handoff and a running preview with remembered pages, the chat is sent one ordinary
 * message asking the assistant to check every remembered screen. The message goes through the
 * chat's normal queue like a typed one, so approvals and limits apply as usual.
 */

/** Marks the message as ours, so a check that edits again is not mistaken for something the user wrote. */
export const AUTO_CHECK_PREFIX = '[Automatic design check]';

/** Checks in a row without the user writing anything: the check may fix things, and fixing may call for another look, but not for ever. */
export const AUTO_CHECK_LIMIT = 2;

export interface AutoCheckInput {
  enabled: boolean;
  hasHandoffPackage: boolean;
  previewRunning: boolean;
  /** Screens whose page is remembered. */
  routedScreens: number;
  /** Files the turn that just ended changed. */
  changedFiles: number;
  /** What the user wrote last (or what the last message was). */
  lastUserText: string;
  /** Automatic checks since the user last wrote something. */
  attemptsSoFar: number;
}

export interface AutoCheckDecision {
  text: string;
  /** Automatic checks counted after this one. */
  attempts: number;
}

export function isAutoCheckMessage(text: string): boolean {
  return text.trimStart().startsWith(AUTO_CHECK_PREFIX);
}

/** The message to send, or null when no check is due. Pure. */
export function decideAutoDesignCheck(input: AutoCheckInput): AutoCheckDecision | null {
  if (!input.enabled || !input.hasHandoffPackage || !input.previewRunning || input.routedScreens === 0 || input.changedFiles === 0) return null;
  // A message from the user starts the count again; our own message continues it.
  const attempts = isAutoCheckMessage(input.lastUserText) ? input.attemptsSoFar + 1 : 1;
  if (attempts > AUTO_CHECK_LIMIT) return null;
  return {
    attempts,
    text: `${AUTO_CHECK_PREFIX} Run compare_to_design with all_screens: true, and fix the regions that really differ from the design. If nothing differs, say so in one short sentence and change nothing.`,
  };
}
