import { Shield } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '@flexcrew/ui';
import type { PendingApproval } from '../../../../shared/types/approval.js';
import { useAllowSuggestion } from '../../hooks/useAllowSuggestion.js';
import { alwaysAllowLabel, approvalTypeLabel, canAlwaysAllow } from '../../lib/approvals.js';

interface ApprovalModalProps {
  approval: PendingApproval;
  onApprove: (choice: 'once' | 'always' | 'deny') => void;
}

export function ApprovalModal({ approval, onApprove }: ApprovalModalProps) {
  const suggestion = useAllowSuggestion(approval);
  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onApprove('deny'); }}
      icon={Shield}
      title="Approval required"
      description={approvalTypeLabel(approval.type)}
      footerStart={suggestion.label ? (
        <Button variant="outline" onClick={suggestion.accept} data-testid="allow-suggestion" title="You have allowed this kind of command several times. It only reads; FlexCrew checks that every time before running it without asking.">{suggestion.label}</Button>
      ) : undefined}
      footer={
        <>
          <Button variant="outline" onClick={() => onApprove('deny')}>Deny</Button>
          {canAlwaysAllow(approval.type) && (
            <Button variant="secondary" onClick={() => onApprove('always')}>
              {alwaysAllowLabel(approval.type)}
            </Button>
          )}
          <Button variant="primary" onClick={() => onApprove('once')}>Allow once</Button>
        </>
      }
    >
      <pre className="m-0 max-h-60 select-text overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-4 font-mono text-xs leading-relaxed text-foreground">
        {approval.details}
      </pre>
    </AppDialog>
  );
}
