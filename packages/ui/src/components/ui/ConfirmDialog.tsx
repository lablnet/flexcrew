import type { ReactNode } from 'react';
import { Button } from '@lablnet/ui';
import { AppDialog } from './AppDialog.js';
import { InlineError } from './InlineError.js';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Red confirm button for irreversible actions. */
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Yes/no confirmation using the shared dialog layout (Cancel first, the confirming action last). */
export function ConfirmDialog({ open, title, description, confirmLabel, destructive, busy, error, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <AppDialog
      open={open}
      onOpenChange={(next) => { if (!next && !busy) onCancel(); }}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={busy} className={destructive ? 'bg-red-600 text-solid hover:bg-red-700' : undefined} onClick={onConfirm}>
            {busy ? 'Working…' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm leading-relaxed text-subtle-light">
        <p className="m-0">{description}</p>
        {error && <InlineError title="Couldn’t complete that" message={error} />}
      </div>
    </AppDialog>
  );
}
