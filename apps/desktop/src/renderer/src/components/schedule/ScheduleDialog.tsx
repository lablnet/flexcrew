import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@lablnet/ui';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ScheduleInput } from '../../../../shared/types/workspace.js';
import { CreateScheduleForm } from './CreateScheduleForm.js';

interface ScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schedule?: ScheduledTask | null;
  schedules: ScheduledTask[];
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onSave: (input: ScheduleInput) => void | Promise<unknown>;
  onDelete: (id: string) => void;
  onPickFolder: () => void;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

export function ScheduleDialog({
  open,
  onOpenChange,
  schedule,
  onSave,
  onCreateWithAgent,
  ...formProps
}: ScheduleDialogProps) {
  const handleSave = async (input: ScheduleInput) => {
    await onSave(input);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-surface-panel border-white/[0.08] text-white max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{schedule ? 'Edit schedule' : 'New schedule'}</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {schedule
              ? 'Update when and what the agent should run automatically.'
              : 'Configure when and what the agent should run automatically.'}
          </DialogDescription>
        </DialogHeader>
        <CreateScheduleForm
          {...formProps}
          schedule={schedule}
          onSave={handleSave}
          onCreateWithAgent={() => {
            onOpenChange(false);
            onCreateWithAgent();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
