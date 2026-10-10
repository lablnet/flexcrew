import { Shield } from 'lucide-react';
import { Button } from '@lablnet/ui';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { useRevealOnMount } from '../../hooks/useRevealOnMount.js';
import { useAllowSuggestion } from '../../hooks/useAllowSuggestion.js';
import { alwaysAllowLabel, approvalTypeLabel, canAlwaysAllow } from '../../lib/approvals.js';
import { onEscape } from '../../lib/promptKeys.js';

interface InlineApprovalCardProps {
  approval: PendingApproval;
  onApprove: (choice: ApprovalChoice) => void;
  compact?: boolean;
}

/** An approval request shown at the end of the conversation that asked for it. */
export function InlineApprovalCard({ approval, onApprove, compact = false }: InlineApprovalCardProps) {
  const ref = useRevealOnMount<HTMLDivElement>();
  const suggestion = useAllowSuggestion(approval);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-labelledby={`approval-${approval.id}`}
      onKeyDown={onEscape(() => onApprove('deny'))}
      data-testid="inline-approval"
      className={`${compact ? 'my-2 p-2.5' : 'my-3 p-3.5'} rounded-xl border border-amber-400/30 bg-amber-400/[0.06] text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50`}
    >
      <div className="flex items-start gap-2.5">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p id={`approval-${approval.id}`} className="m-0 text-sm font-medium text-white">Approval needed</p>
          <p className="m-0 mt-0.5 text-xs text-subtle">{approvalTypeLabel(approval.type)}</p>
        </div>
      </div>
      <pre className="m-0 mt-2.5 max-h-60 select-text overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.08] bg-surface-code p-3 font-mono text-xs leading-relaxed text-white">
        {approval.details}
      </pre>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {suggestion.label && (
          <Button variant="outline" size="sm" onClick={suggestion.accept} data-testid="allow-suggestion" title="You have allowed this kind of command several times. It only reads; FlexCrew checks that every time before running it without asking.">{suggestion.label}</Button>
        )}
        <Button variant="outline" size="sm" onClick={() => onApprove('deny')}>Deny</Button>
        {canAlwaysAllow(approval.type) && (
          <Button variant="secondary" size="sm" onClick={() => onApprove('always')}>{alwaysAllowLabel(approval.type)}</Button>
        )}
        <Button variant="primary" size="sm" onClick={() => onApprove('once')}>Allow once</Button>
      </div>
    </div>
  );
}
