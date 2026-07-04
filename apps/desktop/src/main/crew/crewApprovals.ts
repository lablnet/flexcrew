import {
  canAnswerFromCrew,
  CREW_APPROVAL_ARM_DELAY_MS,
  type CrewApprovalChoice,
} from '@flexcrew/core/services/crew/index.js';
import type { PresenceApprovalSummary } from '@flexcrew/core/services/voice/index.js';

/*
 * Pure host-side rules for answering tool approvals from the Desktop Crew window. Kept free of
 * Electron and settings imports so the security decisions are unit-testable under plain Node.
 */

/** Longest approval type / details strings kept in presence (longer details are never Crew-answerable). */
export const MAX_APPROVAL_TYPE_CHARS = 64;
export const MAX_APPROVAL_DETAILS_CHARS = 500;
/** Approval ids are short host-generated tokens; anything longer is rejected before lookup. */
const MAX_APPROVAL_ID_CHARS = 128;

/** The approval currently shown on presence surfaces and when it became the shown one. */
export interface ShownApproval {
  approval: PresenceApprovalSummary;
  /** `Date.now()` when this approval became the first outstanding one (start of its arm delay). */
  shownAt: number;
}

/**
 * Host-side presence summary for an `agent:approval-needed` payload. `crewCanAnswer` is derived from
 * the raw (untruncated) values: the Crew may answer only a known safe type whose full details fit in
 * the bubble, so the user never approves text they could not see.
 */
export function summarizeApproval(data: Record<string, unknown>): PresenceApprovalSummary {
  const id = String(data.id ?? '');
  const rawType = typeof data.type === 'string' ? data.type : 'approval';
  const rawDetails = typeof data.details === 'string' ? data.details : 'Action needs your confirmation';
  return {
    id,
    type: rawType.slice(0, MAX_APPROVAL_TYPE_CHARS),
    details: rawDetails.slice(0, MAX_APPROVAL_DETAILS_CHARS),
    crewCanAnswer: !!id && canAnswerFromCrew(rawType) && rawDetails.length <= MAX_APPROVAL_DETAILS_CHARS,
  };
}

/** Inputs to `decideCrewApproval`; `requestedId` and `choice` come straight from the renderer. */
export interface CrewApprovalRequest {
  requestedId: unknown;
  choice: unknown;
  /** The approval presence currently shows, from `voicePresenceBus.shownApproval()`. */
  shown: ShownApproval | null;
  now: number;
}

export type CrewApprovalDecision =
  | { ok: true; id: string; choice: CrewApprovalChoice }
  | { ok: false; error: string };

/**
 * Decide whether a Desktop Crew request to answer an approval may proceed.
 *
 * Preconditions checked, in order (fail closed on any miss):
 * - `requestedId` is a non-empty bounded string and `choice` is exactly `'once'` or `'deny'`
 *   (`'always'` is reserved for the main window's full dialog);
 * - the id matches the approval presence is showing right now, so a stale or queued approval can
 *   never be answered blind;
 * - that approval's type still passes `canAnswerFromCrew` and the host marked it `crewCanAnswer`
 *   (defense in depth: both are re-checked rather than trusting either alone);
 * - it has been visible for at least `CREW_APPROVAL_ARM_DELAY_MS` when approving.
 *   Denying is always allowed immediately because it can only reduce what the agent may do.
 */
export function decideCrewApproval({ requestedId, choice, shown, now }: CrewApprovalRequest): CrewApprovalDecision {
  if (typeof requestedId !== 'string' || !requestedId || requestedId.length > MAX_APPROVAL_ID_CHARS) {
    return { ok: false, error: 'Approval id must be a non-empty string.' };
  }
  if (choice !== 'once' && choice !== 'deny') {
    return { ok: false, error: 'The Desktop Crew can only allow once or deny.' };
  }
  if (!shown || shown.approval.id !== requestedId) {
    return { ok: false, error: 'This approval is no longer waiting. Open FlexCrew to review.' };
  }
  const { approval } = shown;
  if (!approval.crewCanAnswer || !canAnswerFromCrew(approval.type)) {
    return { ok: false, error: 'This approval needs a closer look. Open FlexCrew to review it.' };
  }
  if (choice === 'once' && now - shown.shownAt < CREW_APPROVAL_ARM_DELAY_MS) {
    return { ok: false, error: 'Please read the request before approving it.' };
  }
  return { ok: true, id: requestedId, choice };
}
