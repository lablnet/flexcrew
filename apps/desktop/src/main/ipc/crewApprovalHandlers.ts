import type { IpcMainInvokeEvent } from 'electron';
import type { CrewApprovalChoice } from '@flexcrew/core/services/voice/index.js';
import { decideCrewApproval, type ShownApproval } from '../crews/crewApprovals.js';

/** Collaborators for the Crew approval route, injected so the route owns only validation and routing. */
export interface CrewApprovalDeps {
  /** The approval presence currently shows (`voicePresenceBus.shownApproval`). */
  shownApproval: () => ShownApproval | null;
  /** Answer an outstanding approval (`resolveApproval` from agentHost). */
  resolveApproval: (id: string, choice: CrewApprovalChoice) => void;
  now?: () => number;
}

/**
 * Register `crew:resolve-approval`, which lets the Desktop Crew allow once or deny the approval it
 * is showing. The `handle` wrapper runs `assertApplicationSender(event, channel)`, so only the main
 * frame of a FlexCrew-owned window with this channel in scope (see `CREW_ALLOWED_CHANNELS`) reaches
 * here; every argument is still treated as untrusted and checked by `decideCrewApproval`.
 */
export function registerCrewApprovalHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void,
  deps: CrewApprovalDeps
): void {
  const now = deps.now ?? Date.now;
  handle('crew:resolve-approval', (_event, requestedId: unknown, choice: unknown) => {
    const decision = decideCrewApproval({ requestedId, choice, shown: deps.shownApproval(), now: now() });
    if (!decision.ok) throw new Error(decision.error);
    deps.resolveApproval(decision.id, decision.choice);
    return true;
  });
}
