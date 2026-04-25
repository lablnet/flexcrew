import { ArrowLeft } from 'lucide-react';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../../../shared/types/workspace.js';
import { SchedulePanel } from './SchedulePanel.js';

interface SchedulePageProps {
  schedules: ScheduledTask[];
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onBack: () => void;
  onSave: (input: ScheduleInput) => void;
  onDelete: (id: string) => void;
  onPickFolder: () => void;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

export function SchedulePage(props: SchedulePageProps) {
  const { onBack, ...panelProps } = props;

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[#161619] text-white">
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:text-white hover:bg-white/[0.06] bg-transparent border-0 cursor-pointer transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <h2 className="text-sm font-semibold m-0">Scheduled</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <SchedulePanel {...panelProps} />
      </div>
    </div>
  );
}