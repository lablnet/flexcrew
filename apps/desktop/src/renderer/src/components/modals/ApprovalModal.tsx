import { Shield } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
} from '@lablnet/ui';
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
      return 'Skill network access';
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
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onApprove('deny');
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20">
              <Shield className="h-5 w-5 text-amber-400" />
            </div>
            <div className="text-left">
              <DialogTitle>Approval required</DialogTitle>
              <DialogDescription>{typeLabel(approval.type)}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-4 text-xs leading-relaxed text-foreground select-text font-mono">
          {approval.details}
        </pre>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" className="flex-1" onClick={() => onApprove('deny')}>
            Deny
          </Button>
          <Button variant="primary" className="flex-1" onClick={() => onApprove('once')}>
            Allow once
          </Button>
          {!['skill_network', 'integration_action', 'filesystem_access'].includes(
            approval.type
          ) && (
            <Button variant="secondary" className="flex-1" onClick={() => onApprove('always')}>
              {approval.type === 'desktop_control' ? 'Always allow app' : 'Always allow'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
