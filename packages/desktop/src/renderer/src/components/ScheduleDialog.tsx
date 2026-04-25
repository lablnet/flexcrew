import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@lablnet/ui';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../../../shared/types/workspace.js';
import { SchedulePanel } from './SchedulePanel.js';

interface ScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schedules: ScheduledTask[];
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onSave: (input: ScheduleInput) => void;
  onDelete: (id: string) => void;
  onPickFolder: () => void;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

export function ScheduleDialog({
  open,
  onOpenChange,
  ...panelProps
}: ScheduleDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0 overflow-hidden bg-[#1a1a24] border-white/[0.08] text-white">
        <DialogHeader className="px-4 pt-4 pb-0">
          <DialogTitle>New schedule</DialogTitle>
        </DialogHeader>
        <div className="max-h-[70vh] overflow-hidden">
          <SchedulePanel {...panelProps} />
        </div>
      </DialogContent>
    </Dialog>
  );
}