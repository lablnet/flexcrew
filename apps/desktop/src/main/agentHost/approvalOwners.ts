/** Which chat holds which waiting approval, across every host the app keeps (open, background, beside, in a window). */

export interface ApprovalHostLike {
  sessionName(): string | undefined;
  turns: { pendingInteractions(): ReadonlyArray<{ kind: string; id: string; type?: string; details?: string }> };
}

export interface ApprovalHostSource<H extends ApprovalHostLike> {
  active: H;
  parked(): H[];
  secondary(): H[];
}

/** The open chat's host first, then the background ones, then those beside or in a window. */
export const approvalHosts = <H extends ApprovalHostLike>(hosts: ApprovalHostSource<H>): H[] => [hosts.active, ...hosts.parked(), ...hosts.secondary()];

/** Approvals waiting in every chat that has a host (the open one included), with the chat each belongs to. */
export function waitingApprovals<H extends ApprovalHostLike>(hosts: ApprovalHostSource<H>): Array<{ sessionName: string; id: string; type: string; details: string }> {
  return approvalHosts(hosts).flatMap(host => host.turns.pendingInteractions().flatMap(item => (
    item.kind === 'approval' ? [{ sessionName: host.sessionName() ?? '', id: item.id, type: item.type ?? '', details: item.details ?? '' }] : []
  )));
}

/** The host that owns approval `id`, or the open chat's host when none does (the answer is then ignored by it). */
export function approvalOwner<H extends ApprovalHostLike>(hosts: ApprovalHostSource<H>, id: string): H {
  return approvalHosts(hosts).find(host => host.turns.pendingInteractions().some(item => item.kind === 'approval' && item.id === id)) ?? hosts.active;
}
