import { useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import type { FinanceProposal } from '@flexcrew/core/types/finance.js';
import { formatFinanceMoney } from './styles.js';

interface FinanceProposalCardProps {
  proposal: FinanceProposal;
  currency?: string;
  disabled?: boolean;
  statusOverride?: 'pending' | 'approved' | 'rejected';
  onApprove: (proposal: FinanceProposal) => void;
  onReject: (proposal: FinanceProposal) => void;
}

export function FinanceProposalCard({
  proposal,
  currency = 'USD',
  disabled = false,
  statusOverride,
  onApprove,
  onReject,
}: FinanceProposalCardProps) {
  const [internalStatus, setInternalStatus] = useState<'pending' | 'approved' | 'rejected'>(proposal.status);
  const status = statusOverride ?? internalStatus;

  const handleApprove = () => {
    setInternalStatus('approved');
    onApprove(proposal);
  };

  const handleReject = () => {
    setInternalStatus('rejected');
    onReject(proposal);
  };

  return (
    <div className="my-3 rounded-2xl border border-indigo-500/30 bg-gradient-to-b from-indigo-950/20 to-black/30 p-4 shadow-xl backdrop-blur-sm">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand/20 text-brand-light ring-1 ring-brand/30">
            <Sparkles size={14} />
          </div>
          <div>
            <h4 className="m-0 text-xs font-semibold text-white">
              {proposal.type === 'add_transaction' && 'Proposed Transaction'}
              {proposal.type === 'update_budget' && 'Proposed Budget Update'}
              {proposal.type === 'add_scenario' && 'Proposed Scenario'}
              {proposal.type === 'rename_workspace' && 'Proposed Workspace Rename'}
            </h4>
            <p className="m-0 text-2xs text-subtle">Review and approve to apply to your draft</p>
          </div>
        </div>

        {status === 'approved' && (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-micro font-medium text-emerald-300 ring-1 ring-emerald-500/20">
            <Check size={12} /> Applied to Draft
          </span>
        )}
        {status === 'rejected' && (
          <span className="flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-micro font-medium text-subtle ring-1 ring-white/10">
            <X size={12} /> Rejected
          </span>
        )}
      </div>

      <div className="py-3">
        <p className="m-0 text-xs leading-relaxed text-subtle-light">{proposal.description}</p>

        {proposal.type === 'add_transaction' && proposal.transaction && (
          <div className="mt-3 rounded-xl border border-white/[0.06] bg-surface-card/50 p-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <span className="text-2xs uppercase tracking-wider text-subtle">Date</span>
                <p className="m-0 mt-0.5 font-medium text-white">{proposal.transaction.date}</p>
              </div>
              <div>
                <span className="text-2xs uppercase tracking-wider text-subtle">Category</span>
                <p className="m-0 mt-0.5 font-medium text-white">{proposal.transaction.category}</p>
              </div>
              <div>
                <span className="text-2xs uppercase tracking-wider text-subtle">Type</span>
                <p className="m-0 mt-0.5 font-medium capitalize text-white">
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-2xs font-semibold ${proposal.transaction.type === 'income'
                        ? 'bg-emerald-500/10 text-emerald-300'
                        : 'bg-rose-500/10 text-rose-300'
                      }`}
                  >
                    {proposal.transaction.type}
                  </span>
                </p>
              </div>
              <div>
                <span className="text-2xs uppercase tracking-wider text-subtle">Amount</span>
                <p
                  className={`m-0 mt-0.5 font-semibold ${proposal.transaction.type === 'income' ? 'text-emerald-300' : 'text-white'
                    }`}
                >
                  {proposal.transaction.type === 'income' ? '+' : '-'}
                  {formatFinanceMoney(currency, proposal.transaction.amount)}
                </p>
              </div>
            </div>
            {proposal.transaction.description && (
              <div className="mt-2.5 border-t border-white/[0.04] pt-2">
                <span className="text-2xs uppercase tracking-wider text-subtle">Note</span>
                <p className="m-0 mt-0.5 text-subtle-light">{proposal.transaction.description}</p>
              </div>
            )}
          </div>
        )}

        {proposal.type === 'update_budget' && proposal.budget && (
          <div className="mt-3 rounded-xl border border-white/[0.06] bg-surface-card/50 p-3 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-2xs uppercase tracking-wider text-subtle">Category</span>
                <p className="m-0 mt-0.5 font-medium text-white">{proposal.budget.category}</p>
              </div>
              <div className="text-right">
                <span className="text-2xs uppercase tracking-wider text-subtle">Budget Limit</span>
                <p className="m-0 mt-0.5 font-semibold text-brand-light">
                  {formatFinanceMoney(currency, proposal.budget.amount)}
                </p>
              </div>
            </div>
          </div>
        )}

        {proposal.type === 'rename_workspace' && proposal.workspaceName && (
          <div className="mt-3 rounded-xl border border-white/[0.06] bg-surface-card/50 p-3 text-xs">
            <span className="text-2xs uppercase tracking-wider text-subtle">New Workspace Name</span>
            <p className="m-0 mt-0.5 font-medium text-white">{proposal.workspaceName}</p>
          </div>
        )}
      </div>

      {status === 'pending' && (
        <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
          <button
            type="button"
            disabled={disabled}
            onClick={handleReject}
            className="rounded-lg px-3 py-1.5 text-xs text-subtle hover:text-white hover:bg-white/[0.06] transition disabled:opacity-50"
          >
            Deny
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={handleApprove}
            className="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white shadow-md hover:bg-brand-hover transition disabled:opacity-50"
          >
            <Check size={13} />
            Approve & Apply
          </button>
        </div>
      )}

      {status === 'approved' && (
        <p className="m-0 mt-2 text-micro text-subtle border-t border-white/[0.04] pt-2">
          Applied to workspace draft. Click <strong>"Save workspace"</strong> in the top header to save this revision.
        </p>
      )}
    </div>
  );
}

