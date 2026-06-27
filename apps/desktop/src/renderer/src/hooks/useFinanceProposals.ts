import { useEffect, useState } from 'react';
import { resolveProposalStatus, type FinanceProposalDecision, type FinanceProposalStatus } from '@flexcrew/core/services/finance/proposals.js';
import type { FinanceProposal, FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import { loadProposalDecisions, recordProposalDecisions } from '../lib/financeProposalDecisions.js';

/** What the chat transcript needs to render Finance proposal cards without owning any state. */
export interface FinanceProposalController {
  currency: string;
  disabled: boolean;
  statusFor(proposal: FinanceProposal): FinanceProposalStatus;
  approve(proposal: FinanceProposal): void;
  reject(proposal: FinanceProposal): void;
}

interface ProposalSource {
  workspace: FinanceWorkspaceInput | null;
  appliedProposalIds: ReadonlySet<string>;
  savedProposalIds: readonly string[];
  applyProposal(proposal: FinanceProposal): FinanceWorkspaceInput | null;
}

/**
 * Proposal card state for the Finance conversation. Card status is derived from the open draft
 * and durable decisions, so discarding or reloading a draft makes its applied cards approvable again.
 */
export function useFinanceProposals(
  store: ProposalSource,
  options: { disabled: boolean; onApplied?: (proposal: FinanceProposal, draft: FinanceWorkspaceInput) => void },
): FinanceProposalController {
  const [decisions, setDecisions] = useState<Record<string, FinanceProposalDecision>>(loadProposalDecisions);

  // A save turns the proposals applied in that draft into durable "saved" decisions.
  useEffect(() => {
    if (store.savedProposalIds.length) setDecisions(recordProposalDecisions(store.savedProposalIds, 'saved'));
  }, [store.savedProposalIds]);

  const context = { workspaceId: store.workspace?.id, revision: store.workspace?.revision, appliedIds: store.appliedProposalIds, decisions };

  return {
    currency: store.workspace?.data.currency ?? 'USD',
    disabled: options.disabled,
    statusFor: (proposal) => resolveProposalStatus(proposal, context),
    approve: (proposal) => {
      if (resolveProposalStatus(proposal, context) !== 'pending') return;
      const draft = store.applyProposal(proposal);
      if (draft) options.onApplied?.(proposal, draft);
    },
    reject: (proposal) => setDecisions(recordProposalDecisions([proposal.id], 'rejected')),
  };
}
