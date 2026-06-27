import { ShieldAlert } from 'lucide-react';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { alwaysAllowLabel, canAlwaysAllow } from '../../lib/approvals.js';

interface CallApprovalCardProps {
  approval: PendingApproval;
  onApprove: (choice: ApprovalChoice) => void;
}

/**
 * Inline approval prompt shown inside the full-screen call view. While that view is open the
 * global ApprovalModal is suppressed (see App), so exactly one approval UI is visible.
 */
export function CallApprovalCard({ approval, onApprove }: CallApprovalCardProps) {
  return (
    <div
      role="alertdialog"
      aria-label="Tool approval required"
      className="flex w-full max-w-lg flex-col gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs text-amber-300"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-amber-300">Tool approval required ({approval.type})</div>
          <p className="mt-1 mb-0 max-h-20 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-white">
            {approval.details}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onApprove('deny')}
          className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs text-white hover:bg-red-500/25 cursor-pointer"
        >
          Deny
        </button>
        {canAlwaysAllow(approval.type) && (
          <button
            type="button"
            onClick={() => onApprove('always')}
            className="rounded-lg border border-white/15 bg-white/[0.1] px-2.5 py-1 text-xs text-white hover:bg-white/[0.18] cursor-pointer"
          >
            {alwaysAllowLabel(approval.type)}
          </button>
        )}
        <button
          type="button"
          onClick={() => onApprove('once')}
          className="rounded-lg border-0 bg-brand px-3 py-1 text-xs font-semibold text-brand-on hover:bg-brand-light cursor-pointer"
        >
          Allow once
        </button>
      </div>
    </div>
  );
}
