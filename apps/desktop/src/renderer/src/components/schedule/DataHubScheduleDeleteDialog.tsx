import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@lablnet/ui';
import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import { useDataHubScheduleDelete } from '../../hooks/useDataHubDelete.js';

/** Confirm removal of the recurring definition while keeping its template and extracted records. */
export function DataHubScheduleDeleteDialog({
  schedule,
  pending,
  onClose,
}: {
  schedule: DataHubSchedule;
  pending: boolean;
  onClose(): void;
}) {
  const { busy, error, remove } = useDataHubScheduleDelete(schedule, pending, onClose);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-w-sm bg-surface-panel border-white/[0.08] text-white">
        <DialogHeader>
          <DialogTitle>Delete schedule?</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Delete “{schedule.name}” and its alerts? It will no longer run automatically. The
            template and extracted records are kept.
          </DialogDescription>
        </DialogHeader>
        {pending && (
          <p className="text-sm text-muted-foreground">
            Finish or cancel the active run before deleting.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || pending}
            className="bg-red-600 hover:bg-red-700"
            onClick={() => void remove()}
          >
            {busy ? 'Deleting…' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
