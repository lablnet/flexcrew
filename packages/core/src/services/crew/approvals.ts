import {
  HIGH_IMPACT_APPROVAL_TYPES,
  SENSITIVE_APPROVAL_TYPES,
  isKnownApprovalType,
} from '../agent/approvalPolicy.js';

/**
 * Desktop Crew approval rules. Which approval kinds exist and how sensitive they are lives in
 * `services/agent/approvalPolicy.ts`; this file only adds what is specific to answering from the
 * small floating Crew window.
 */

/**
 * Minimum time an approval must have been shown before the Desktop Crew may answer it. The Crew
 * floats above other apps, so this guards against a click meant for something else landing on a
 * button that has just appeared under the cursor.
 */
export const CREW_APPROVAL_ARM_DELAY_MS = 750;

/** Choices the Desktop Crew may send; "always" is reserved for the main window. */
export type CrewApprovalChoice = 'once' | 'deny';

/**
 * Whether an approval of this type may be answered (allow once / deny) from the Desktop Crew.
 * Only known, non-sensitive, non-high-impact kinds qualify; unknown types are refused.
 */
export function canAnswerFromCrew(type: string): boolean {
  return (
    isKnownApprovalType(type) &&
    !SENSITIVE_APPROVAL_TYPES.has(type) &&
    !HIGH_IMPACT_APPROVAL_TYPES.has(type)
  );
}


/** One approval waiting somewhere in the app, as the Desktop Crew sees the inbox. */
export interface CrewApprovalCandidate {
  id: string;
  type: string;
  /** Host-computed: known safe type and details that fit the bubble untruncated. */
  crewCanAnswer: boolean;
  /** `Date.now()` when the host first saw it. */
  since: number;
}

/**
 * Which approval the Desktop Crew shows when several chats are waiting: the OLDEST one the Crew may
 * answer. Everything else is only counted, and the Crew tells the user to open the app. When none
 * can be answered from the Crew, the oldest is shown so the user knows something waits (the bubble
 * offers no buttons for it). Pure, so the host and tests share the rule.
 */
export function pickShownApproval<T extends CrewApprovalCandidate>(candidates: readonly T[]): { shown: T | null; others: number } {
  if (candidates.length === 0) return { shown: null, others: 0 };
  // `sort` is stable, so arrival order breaks ties.
  const oldestFirst = [...candidates].sort((a, b) => a.since - b.since);
  const shown = oldestFirst.find(item => item.crewCanAnswer && canAnswerFromCrew(item.type)) ?? oldestFirst[0]!;
  return { shown, others: candidates.length - 1 };
}

/** Counts of chats by state, as the Crew shows them. */
export interface CrewChatCounts {
  running: number;
  waiting: number;
  finished: number;
}

/** The Crew's one-line summary of the other chats ("2 working · 1 needs you"), or null when there is nothing to say. */
export function crewChatSummary(counts: CrewChatCounts): string | null {
  const parts: string[] = [];
  if (counts.running > 0) parts.push(`${counts.running} working`);
  if (counts.waiting > 0) parts.push(`${counts.waiting} ${counts.waiting === 1 ? 'needs' : 'need'} you`);
  if (counts.finished > 0) parts.push(`${counts.finished} done`);
  return parts.length ? parts.join(' · ') : null;
}

/** What the Crew says about approvals it is not showing ("2 more are waiting in the app"), or null. */
export function moreApprovalsText(others: number): string | null {
  if (!Number.isFinite(others) || others <= 0) return null;
  return others === 1 ? '1 more request is waiting in the app.' : `${others} more requests are waiting in the app.`;
}
