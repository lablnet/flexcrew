import { Check, Clock, Save, Sparkles, X } from 'lucide-react';
import type { FinanceHoldingInput, FinanceProposal, FinanceTransactionInput } from '@flexcrew/core/types/finance.js';
import type { FinanceProposalStatus } from '@flexcrew/core/services/finance/proposals.js';
import { scenarioRunwayLabel } from '../../lib/financePresentation.js';
import { holdingNote } from '../../lib/financePortfolioView.js';
import { formatFinanceMoney } from './styles.js';

interface FinanceProposalCardProps {
  proposal: FinanceProposal;
  currency?: string;
  /** Derived by the caller from the open draft and saved decisions; the card holds no state. */
  status: FinanceProposalStatus;
  disabled?: boolean;
  onApprove: () => void;
  onReject: () => void;
}

const titles: Record<FinanceProposal['type'], string> = {
  add_transaction: 'Proposed Transaction',
  update_transaction: 'Proposed Correction',
  delete_transaction: 'Proposed Deletion',
  update_budget: 'Proposed Budget Update',
  add_scenario: 'Proposed Scenario',
  rename_workspace: 'Proposed Workspace Rename',
  add_holding: 'Proposed Holding',
  update_holding: 'Proposed Holding Correction',
  remove_holding: 'Proposed Holding Removal',
};

const label = 'text-2xs uppercase tracking-wider text-subtle';
const box = 'mt-3 rounded-xl border border-white/[0.06] bg-surface-card/50 p-3 text-xs';

function TransactionDetails({ transaction, currency, muted = false }: { transaction: FinanceTransactionInput; currency: string; muted?: boolean }) {
  return (
    <div className={muted ? 'opacity-60 line-through decoration-white/30' : ''}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div><span className={label}>Date</span><p className="m-0 mt-0.5 font-medium text-white">{transaction.date}</p></div>
        <div><span className={label}>Category</span><p className="m-0 mt-0.5 font-medium text-white">{transaction.category}</p></div>
        <div>
          <span className={label}>Type</span>
          <p className="m-0 mt-0.5 font-medium capitalize text-white">
            <span className={`inline-block rounded px-1.5 py-0.5 text-2xs font-semibold ${transaction.type === 'income' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>{transaction.type}</span>
          </p>
        </div>
        <div>
          <span className={label}>Amount</span>
          <p className={`m-0 mt-0.5 font-semibold ${transaction.type === 'income' ? 'text-emerald-300' : 'text-white'}`}>
            {transaction.type === 'income' ? '+' : '-'}{formatFinanceMoney(currency, transaction.amount)}
          </p>
        </div>
      </div>
      {transaction.description && (
        <div className="mt-2.5 border-t border-white/[0.04] pt-2">
          <span className={label}>Note</span>
          <p className="m-0 mt-0.5 text-subtle-light">{transaction.description}</p>
        </div>
      )}
    </div>
  );
}

function HoldingDetails({ holding, muted = false }: { holding: FinanceHoldingInput; muted?: boolean }) {
  const note = holdingNote(holding);
  return (
    <div className={muted ? 'opacity-60 line-through decoration-white/30' : ''}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div><span className={label}>Symbol</span><p className="m-0 mt-0.5 font-medium text-white">{holding.symbol}</p></div>
        <div><span className={label}>Quantity</span><p className="m-0 mt-0.5 font-medium text-white">{holding.quantity}</p></div>
        <div><span className={label}>Currency</span><p className="m-0 mt-0.5 font-medium text-white">{holding.currency}</p></div>
        <div><span className={label}>Total paid</span><p className="m-0 mt-0.5 font-medium text-white">{holding.costBasis === undefined ? 'Unknown' : formatFinanceMoney(holding.currency, holding.costBasis)}</p></div>
      </div>
      {note && <p className="m-0 mt-2 text-subtle-light">{note}</p>}
    </div>
  );
}

function ScenarioDetails({ proposal, currency }: { proposal: FinanceProposal; currency: string }) {
  const scenario = proposal.scenario!;
  const runway = scenarioRunwayLabel(scenario);
  const money = (value: number) => formatFinanceMoney(currency, value);
  const rows: Array<[string, string]> = [
    ['Starting cash', money(scenario.startingCash)],
    ['Monthly cash in', money(scenario.monthlyIncome)],
    ['Monthly cash out', money(scenario.monthlyExpenses)],
    ['Extra monthly cost', money(scenario.additionalMonthlyCost)],
    ['Cash-in change', `${scenario.incomeChangePercent}%`],
    ['One-time cost', money(scenario.oneTimeCost)],
  ];
  return (
    <div className={box}>
      <p className="m-0 font-medium text-white">{scenario.name}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
        {rows.map(([name, value]) => <div key={name} className="flex justify-between gap-2"><dt className="text-subtle">{name}</dt><dd className="m-0 text-white">{value}</dd></div>)}
      </dl>
      <p className="m-0 mt-2.5 border-t border-white/[0.04] pt-2 text-brand-light">Runway: {runway}</p>
    </div>
  );
}

export function FinanceProposalCard({
  proposal,
  currency = 'USD',
  status,
  disabled = false,
  onApprove,
  onReject,
}: FinanceProposalCardProps) {
  return (
    <div aria-label={titles[proposal.type]} className="my-3 rounded-2xl border border-indigo-500/30 bg-brand/5 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand/20 text-brand-light ring-1 ring-brand/30">
            <Sparkles size={14} />
          </div>
          <div>
            <h4 className="m-0 text-xs font-semibold text-white">{titles[proposal.type]}</h4>
            <p className="m-0 text-2xs text-subtle">Review and approve to apply to your draft</p>
          </div>
        </div>

        {status === 'applied' && (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-micro font-medium text-emerald-300 ring-1 ring-emerald-500/20">
            <Check size={12} /> Applied to Draft
          </span>
        )}
        {status === 'saved' && (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-micro font-medium text-emerald-300 ring-1 ring-emerald-500/20">
            <Save size={12} /> Saved
          </span>
        )}
        {status === 'stale' && (
          <span className="flex items-center gap-1 rounded-full bg-amber-400/10 px-2.5 py-1 text-micro font-medium text-amber-300 ring-1 ring-amber-400/20">
            <Clock size={12} /> Outdated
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
          <div className={box}><TransactionDetails transaction={proposal.transaction} currency={currency} /></div>
        )}

        {proposal.type === 'update_transaction' && proposal.transaction && (
          <div className={`${box} space-y-3`}>
            <p className="m-0 text-2xs text-subtle">Row {proposal.sourceRow}</p>
            {proposal.previous && <TransactionDetails transaction={proposal.previous} currency={currency} muted />}
            <TransactionDetails transaction={proposal.transaction} currency={currency} />
          </div>
        )}

        {proposal.type === 'delete_transaction' && (
          <div className={`${box} space-y-2`}>
            <p className="m-0 text-2xs text-rose-300">Remove row {proposal.sourceRow}</p>
            {proposal.previous && <TransactionDetails transaction={proposal.previous} currency={currency} muted />}
          </div>
        )}

        {proposal.type === 'update_budget' && proposal.budget && (
          <div className={box}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className={label}>Category</span>
                <p className="m-0 mt-0.5 font-medium text-white">{proposal.budget.category}</p>
              </div>
              <div>
                <span className={label}>Month</span>
                <p className="m-0 mt-0.5 font-medium text-white">{proposal.budget.month ?? 'Latest month'}</p>
              </div>
              <div className="text-right">
                <span className={label}>Budget Limit</span>
                <p className="m-0 mt-0.5 font-semibold text-brand-light">{formatFinanceMoney(currency, proposal.budget.amount)}</p>
              </div>
            </div>
          </div>
        )}

        {proposal.type === 'add_scenario' && proposal.scenario && <ScenarioDetails proposal={proposal} currency={currency} />}

        {proposal.type === 'add_holding' && proposal.holding && <div className={box}><HoldingDetails holding={proposal.holding} /></div>}

        {proposal.type === 'update_holding' && proposal.holding && (
          <div className={`${box} space-y-3`}>
            {proposal.previousHolding && <HoldingDetails holding={proposal.previousHolding} muted />}
            <HoldingDetails holding={proposal.holding} />
          </div>
        )}

        {proposal.type === 'remove_holding' && (
          <div className={`${box} space-y-2`}>
            <p className="m-0 text-2xs text-rose-300">Remove holding</p>
            {proposal.previousHolding && <HoldingDetails holding={proposal.previousHolding} muted />}
          </div>
        )}

        {proposal.type === 'rename_workspace' && proposal.workspaceName && (
          <div className={box}>
            <span className={label}>New Workspace Name</span>
            <p className="m-0 mt-0.5 font-medium text-white">{proposal.workspaceName}</p>
          </div>
        )}
      </div>

      {status === 'pending' && (
        <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] pt-3">
          <button type="button" disabled={disabled} onClick={onReject} className="rounded-lg px-3 py-1.5 text-xs text-subtle hover:text-white hover:bg-white/[0.06] transition disabled:opacity-50">
            Deny
          </button>
          <button type="button" disabled={disabled} onClick={onApprove} className="flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-brand-on shadow-md hover:bg-brand-hover transition disabled:opacity-50">
            <Check size={13} />
            Approve & Apply
          </button>
        </div>
      )}

      {status === 'applied' && (
        <p className="m-0 mt-2 text-micro text-subtle border-t border-white/[0.04] pt-2">
          Applied to workspace draft. Click <strong>"Save workspace"</strong> in the top header to save this revision. Discarding the draft undoes it.
        </p>
      )}

      {status === 'stale' && (
        <p className="m-0 mt-2 text-micro text-subtle border-t border-white/[0.04] pt-2">
          This proposal was made for a different workspace or an older saved revision. Ask Finance again for an up-to-date proposal.
        </p>
      )}
    </div>
  );
}
