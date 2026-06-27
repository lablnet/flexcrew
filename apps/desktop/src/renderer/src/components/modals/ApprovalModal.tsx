import { Shield } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '../ui/AppDialog.js';
import type { PendingApproval } from '../../../../shared/types/approval.js';

interface ApprovalModalProps {
  approval: PendingApproval;
  onApprove: (choice: 'once' | 'always' | 'deny') => void;
}

function typeLabel(type: string): string {
  switch (type) {
    case 'agent_handoff':
      return 'Agent delegation / handoff';
    case 'skill_network':
      return 'VM internet access';
    case 'integration_action':
      return 'Connected app action';
    case 'filesystem_access':
      return 'Additional file access';
    case 'shell':
      return 'Shell command';
    case 'file_write':
      return 'Create / overwrite file';
    case 'file_edit':
      return 'Edit file';
    case 'file_delete':
      return 'Delete file';
    case 'dir_create':
      return 'Folder access';
    case 'path_move':
      return 'Move path';
    case 'desktop_control':
      return 'Desktop App Control';
    default:
      return 'Action';
  }
}

export function ApprovalModal({ approval, onApprove }: ApprovalModalProps) {
  const canAlwaysAllow = !['skill_network', 'integration_action', 'filesystem_access'].includes(approval.type);
  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onApprove('deny'); }}
      icon={Shield}
      title="Approval required"
      description={typeLabel(approval.type)}
      footer={
        <>
          <Button variant="outline" onClick={() => onApprove('deny')}>Deny</Button>
          {canAlwaysAllow && (
            <Button variant="secondary" onClick={() => onApprove('always')}>
              {approval.type === 'desktop_control' ? 'Always allow app' : 'Always allow'}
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
