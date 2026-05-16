import { useState } from 'react';

export interface DataHubDeleteTarget {
  kind: 'template' | 'dataset';
  id: string;
  name: string;
}
interface DeleteDialogProps {
  target: DataHubDeleteTarget;
  sessionName: string;
  onClose(): void;
  onDeleted(target: DataHubDeleteTarget): void;
}
/** Confirm destructive catalog actions and keep failures visible without closing the dialog. */
export function DataHubDeleteDialog({
  target,
  sessionName,
  onClose,
  onDeleted,
}: DeleteDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Delete only after confirmation, reporting errors without discarding the current dialog. */
  const confirmDelete = async () => {
    if (!target || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      if (
        typeof window.agentApi.deleteDataHubTemplate !== 'function' ||
        typeof window.agentApi.deleteDataHubDataset !== 'function'
      )
        throw new Error(
          'Restart the desktop app to load the updated delete controls. Reloading the page alone does not update Electron preload.'
        );
      if (target.kind === 'template')
        await window.agentApi.deleteDataHubTemplate(sessionName, target.id);
      else await window.agentApi.deleteDataHubDataset(sessionName, target.id);
      onDeleted(target);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-6">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="datahub-delete-title"
        aria-describedby="datahub-delete-description"
        className="w-full max-w-md rounded-xl border border-white/10 bg-surface-panel p-5 text-white shadow-xl"
      >
        <h2 id="datahub-delete-title" className="text-base font-semibold">
          Delete {target.kind}?
        </h2>
        <p className="my-3 text-sm break-words">{target.name}</p>
        <p id="datahub-delete-description" className="text-xs text-subtle-muted">
          {target.kind === 'dataset'
            ? 'This permanently deletes the dataset, all its records, and run history. Saved templates are kept. Associated schedules are disabled.'
            : 'This permanently deletes the template, equivalent duplicate saves, and associated schedules and alerts. Extracted datasets and records are kept.'}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-300">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            autoFocus
            type="button"
            disabled={deleting}
            onClick={() => onClose()}
            className="rounded bg-white/10 px-3 py-2 text-sm text-white border-0 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void confirmDelete()}
            className="rounded bg-red-600 px-3 py-2 text-sm text-white border-0 cursor-pointer"
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}
