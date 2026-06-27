import type { ReactNode } from 'react';
import { parseFinanceProposalOutput } from '@flexcrew/core/services/finance/proposals.js';
import type { ToolOutputItem } from '../../utils/groupToolMessages.js';
import type { FinanceProposalController } from '../../hooks/useFinanceProposals.js';
import { FinanceProposalCard } from './FinanceProposalCard.js';

/**
 * Draws finance_propose_edit results as Approve / Deny cards inside the shared chat transcript.
 * Any other tool output returns null, so the transcript shows it as usual.
 */
export function financeToolOutputRenderer(controller: FinanceProposalController, processing: boolean) {
  return (item: ToolOutputItem): ReactNode | null => {
    const proposal = parseFinanceProposalOutput(item.content);
    if (!proposal) return null;
    return (
      <FinanceProposalCard
        proposal={proposal}
        currency={controller.currency}
        status={controller.statusFor(proposal)}
        disabled={processing || controller.disabled}
        onApprove={() => controller.approve(proposal)}
        onReject={() => controller.reject(proposal)}
      />
    );
  };
}
