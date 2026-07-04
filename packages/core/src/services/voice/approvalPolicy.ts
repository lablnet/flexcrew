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

