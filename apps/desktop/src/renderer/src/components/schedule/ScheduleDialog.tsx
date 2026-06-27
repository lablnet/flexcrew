import { AppDialog } from '../ui/AppDialog.js';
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
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={schedule ? 'Edit schedule' : 'New schedule'}
      description={schedule
        ? 'Update when and what the agent should run automatically.'
        : 'Configure when and what the agent should run automatically.'}
    >
      <CreateScheduleForm
        {...formProps}
        schedule={schedule}
        onSave={handleSave}
        onCreateWithAgent={() => {
          onOpenChange(false);
          onCreateWithAgent();
        }}
      />
    </AppDialog>
  );
}
