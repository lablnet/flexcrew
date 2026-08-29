import type { FinanceProposal, FinanceProposalType } from '../../types/finance.js';

const FINANCE_PROPOSAL_TYPES: readonly string[] = [
  'add_transaction', 'update_transaction', 'delete_transaction', 'update_budget', 'add_scenario', 'rename_workspace',
  'add_holding', 'update_holding', 'remove_holding',
] satisfies FinanceProposalType[];

/**
 * How a proposal card should present itself.
 * - `pending`: can be approved into the current draft.
 * - `applied`: approved into the current, unsaved draft (resets if the draft is discarded).
 * - `saved`: approved and saved with the workspace.
 * - `rejected`: dismissed by the user.
 * - `stale`: made for another workspace or an older revision; ask again instead.
 */
export type FinanceProposalStatus = 'pending' | 'applied' | 'saved' | 'rejected' | 'stale';

/** Durable user decisions; "applied to draft" is deliberately not durable, since drafts are not. */
export type FinanceProposalDecision = 'saved' | 'rejected';

export interface FinanceProposalContext {
  workspaceId?: string;
  revision?: number;
  /** Proposals approved into the current unsaved draft. */
  appliedIds: ReadonlySet<string>;
  decisions: Readonly<Record<string, FinanceProposalDecision | string>>;
}

/** Extract a pending proposal from a finance_propose_edit tool result; other content returns null. */
export function parseFinanceProposalOutput(content: string): FinanceProposal | null {
  if (!content || !content.includes('requiresApproval')) return null;
  try {
    const data = JSON.parse(content);
    const proposal = data?.proposal;
    if (data?.requiresApproval === true && proposal && typeof proposal.id === 'string' && typeof proposal.description === 'string'
      && FINANCE_PROPOSAL_TYPES.includes(proposal.type)) {
      return proposal as FinanceProposal;
    }
  } catch { /* Not a Finance proposal; render as ordinary tool output. */ }
  return null;
}

/** Derive a card's status from the draft and durable decisions; never from stored "approved" flags. */
export function resolveProposalStatus(proposal: FinanceProposal, context: FinanceProposalContext): FinanceProposalStatus {
  const decision = context.decisions[proposal.id];
  if (decision === 'rejected') return 'rejected';
  if (decision === 'saved') return 'saved';
  // Stale beats applied: a proposal applied to a draft that was since replaced must not look current.
  const otherWorkspace = proposal.workspaceId !== undefined && proposal.workspaceId !== context.workspaceId;
  const otherRevision = proposal.revision !== undefined && proposal.revision !== context.revision;
  if (otherWorkspace || otherRevision) return 'stale';
  return context.appliedIds.has(proposal.id) ? 'applied' : 'pending';
}
