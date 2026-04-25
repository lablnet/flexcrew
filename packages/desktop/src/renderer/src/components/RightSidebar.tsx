import { useState } from 'react';
import { ChevronRight, ChevronDown, FolderOpen, Clock, Plus, Folder } from 'lucide-react';
import { frequencyLabel } from '@agentbuild/core/utils/scheduleFrequency.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';
import type { ContextFile, WorkspaceFile } from '../../../shared/types/workspace.js';

interface RightSidebarProps {
  activeProject?: CoworkProject;
  schedules: ScheduledTask[];
  workspaceFiles: WorkspaceFile[];
  contextFiles: ContextFile[];
  onOpenScheduleDialog: () => void;
  onOpenSchedulePage: () => void;
}

function fileBadge(type: string): string {
  if (type === 'folder' || type === 'dir') return 'dir';
  if (type === 'pdf') return 'pdf';
  return type.slice(0, 3) || 'file';
}

export function RightSidebar({
  activeProject,
  schedules,
  workspaceFiles,
  contextFiles,
  onOpenScheduleDialog,
  onOpenSchedulePage,
}: RightSidebarProps) {
  const [contextOpen, setContextOpen] = useState(true);
  const [scheduleOpen, setScheduleOpen] = useState(true);

  const context = contextFiles.length > 0
    ? contextFiles
    : workspaceFiles.slice(0, 6).map((f) => ({
        name: f.name,
        path: f.path,
        type: f.type,
      }));

  return (
    <aside className="w-80 border-l border-white/[0.06] bg-[#1a1a24] flex flex-col h-full overflow-y-auto shrink-0 select-none text-white">
      {/* Progress Panel */}
      <div className="p-4 border-b border-white/[0.06]">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">Progress</h3>
        <div className="flex items-center justify-between px-6 mb-4">
          <div className="flex items-center w-full relative">
            <div className="flex items-center justify-center h-8 w-8 rounded-full border-2 border-[#6366f1] bg-[#6366f1]/20 text-[#a5b4fc] z-10 shrink-0 font-medium text-xs">1</div>
            <div className="h-0.5 bg-[#6366f1] flex-1" />
            <div className="flex items-center justify-center h-8 w-8 rounded-full border-2 border-[#6366f1] bg-[#6366f1]/20 text-[#a5b4fc] z-10 shrink-0 font-medium text-xs">2</div>
            <div className="h-0.5 bg-white/[0.08] flex-1" />
            <div className="flex items-center justify-center h-8 w-8 rounded-full border-2 border-white/[0.12] bg-[#1a1a24] text-muted-foreground z-10 shrink-0 font-medium text-xs">3</div>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground text-center mt-2 m-0">See task progress for longer tasks.</p>
      </div>

      {/* Documents Panel */}
      <div className="border-b border-white/[0.06] hover:bg-white/[0.02] transition">
        <button
          type="button"
          className="flex w-full items-center justify-between p-4 text-left font-medium text-sm text-white bg-transparent border-0 cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <FolderOpen className="h-4 w-4 text-muted-foreground" />
            <span>Documents</span>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>

      {/* Context Panel — includes active project */}
      <div className="p-4 flex-1 flex flex-col min-h-0 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setContextOpen(!contextOpen)}
          className="flex w-full items-center justify-between text-left font-medium text-sm text-white mb-4 bg-transparent border-0 cursor-pointer p-0"
        >
          <span>Context</span>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition ${!contextOpen ? '-rotate-90' : ''}`} />
        </button>

        {contextOpen && (
          <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
            {activeProject && (
              <div className="flex items-center gap-2.5 rounded-lg p-2.5 border bg-white/[0.03] border-white/[0.08] text-white mb-2">
                <div className="flex h-7 w-7 items-center justify-center rounded bg-[#6366f1]/15 text-[#a5b4fc] shrink-0">
                  <Folder className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium m-0">{activeProject.name}</p>
                  <p className="text-[10px] text-muted-foreground m-0 mt-0.5">Active project</p>
                </div>
              </div>
            )}

            {context.length === 0 ? (
              <p className="text-[11px] text-muted-foreground text-center py-4 m-0">
                Track tools and referenced files used in this task.
              </p>
            ) : (
              context.map((item) => (
                <div
                  key={item.path}
                  className="flex items-center gap-2.5 rounded-lg p-2.5 border bg-white/[0.03] border-white/[0.08] text-white"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded bg-[#ec4899]/10 text-[#f472b6] shrink-0 text-xs font-semibold uppercase">
                    {fileBadge(item.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium m-0">{item.name}</p>
                    <p className="text-[10px] text-muted-foreground m-0 mt-0.5">Attached context</p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Scheduled summary */}
      <div className="p-4">
        <button
          type="button"
          onClick={() => setScheduleOpen(!scheduleOpen)}
          className="flex w-full items-center justify-between text-left font-medium text-sm text-white mb-3 bg-transparent border-0 cursor-pointer p-0"
        >
          <span>Scheduled ({schedules.length})</span>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition ${!scheduleOpen ? '-rotate-90' : ''}`} />
        </button>

        {scheduleOpen && (
          <div className="space-y-2">
            {schedules.length === 0 ? (
              <p className="text-[11px] text-muted-foreground m-0">No scheduled tasks yet.</p>
            ) : (
              schedules.slice(0, 4).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={onOpenSchedulePage}
                  className="flex w-full items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-left border-0 cursor-pointer hover:bg-white/[0.06] transition"
                >
                  <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate m-0 text-white">{s.name}</p>
                    <p className="text-[10px] text-muted-foreground m-0">{frequencyLabel(s.frequency)}</p>
                  </div>
                </button>
              ))
            )}
            <button
              type="button"
              onClick={onOpenScheduleDialog}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] py-2 text-xs font-medium text-[#a5b4fc] cursor-pointer transition"
            >
              <Plus className="h-3.5 w-3.5" />
              New schedule
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}