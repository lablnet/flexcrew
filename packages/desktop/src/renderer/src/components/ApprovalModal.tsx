import { Shield, X } from 'lucide-react';
import type { PendingApproval } from '../hooks/useDesktopAgent.js';

interface ApprovalModalProps {
  approval: PendingApproval;
  onApprove: (choice: 'once' | 'always' | 'deny') => void;
}

function typeLabel(type: string): string {
  switch (type) {
    case 'shell': return 'Shell command';
    case 'file_write': return 'Create / overwrite file';
    case 'file_edit': return 'Edit file';
    case 'file_delete': return 'Delete file';
    case 'dir_create': return 'Create directory';
    case 'path_move': return 'Move path';
    default: return 'Action';
  }
}

export function ApprovalModal({ approval, onApprove }: ApprovalModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="mx-4 w-full max-w-lg rounded-2xl border border-white/[0.1] bg-surface-800 p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20">
              <Shield className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-semibold text-white">Approval required</h3>
              <p className="text-sm text-muted">{typeLabel(approval.type)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onApprove('deny')}
            className="rounded-lg p-1 text-muted hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <pre className="mb-6 max-h-40 overflow-auto rounded-xl bg-surface-950 p-4 text-xs leading-relaxed text-white/80 ring-1 ring-white/[0.06]">
          {approval.details}
        </pre>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onApprove('deny')}
            className="flex-1 rounded-xl border border-white/[0.08] px-4 py-2.5 text-sm font-medium text-white/80 transition hover:bg-white/[0.04]"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={() => onApprove('once')}
            className="flex-1 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent-400"
          >
            Allow once
          </button>
          <button
            type="button"
            onClick={() => onApprove('always')}
            className="flex-1 rounded-xl bg-white/[0.08] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/[0.12]"
          >
            Always allow
          </button>
        </div>
      </div>
    </div>
  );
}