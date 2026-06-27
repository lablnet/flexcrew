import { ConfirmDialog } from '../ui/ConfirmDialog.js';

interface FinanceDeleteDialogProps {
  name: string;
  recordCount: number;
  /** Owned by useFinanceWorkspace: whether deletion is in progress, and why it last failed. */
  deleting: boolean;
  error: string;
  onCancel(): void;
  onConfirm(): void;
}

/** Confirmation for permanent workspace deletion; failures stay visible without closing the dialog. */
export function FinanceDeleteDialog({ name, recordCount, deleting, error, onCancel, onConfirm }: FinanceDeleteDialogProps) {
  return (
    <ConfirmDialog
      open
      destructive
      title="Delete Finance workspace?"
      description={
        <>
          <strong className="break-words font-medium text-white">{name}</strong> and its {recordCount.toLocaleString('en-US')} transactions,
          budgets, and scenarios will be permanently deleted. This cannot be undone. Your original import file is not affected, and past
          Finance chats stay in Recents, but their proposals can no longer be approved.
        </>
      }
      confirmLabel="Delete workspace"
      busy={deleting}
      error={error || null}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
