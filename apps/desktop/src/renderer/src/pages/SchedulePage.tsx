import { useEffect, useState } from 'react';
import { Bot, Clock, Loader2, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@lablnet/ui';
import { frequencyLabel } from '@agentbuild/core/utils/scheduleFrequency.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../../../shared/types/workspace.js';
import { CreateScheduleForm } from '../components/schedule/CreateScheduleForm.js';
import { ScheduleRunOutput } from '../components/schedule/ScheduleRunOutput.js';

interface SchedulePageProps {
  schedules: ScheduledTask[];
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onSave: (input: ScheduleInput) => void;
  onRun: (id: string) => Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onSelectSchedule: (id: string) => void;
  runningScheduleIds?: Set<string>;
  onPickFolder: () => void | Promise<unknown>;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

type FormDialogState =
  | { mode: 'create' }
  | { mode: 'edit'; schedule: ScheduledTask }
  | null;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function SchedulePage({
  schedules,
  projects,
  activeProjectId,
  projectRoot,
  coworkWorkspaceFolder,
  permissionMode,
  onSave,
  onRun,
  onDelete,
  onSelectSchedule,
  runningScheduleIds,
  onPickFolder,
  onSetPermissionMode,
  onCreateWithAgent,
}: SchedulePageProps) {
  const [formDialog, setFormDialog] = useState<FormDialogState>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [localRunningId, setLocalRunningId] = useState<string | null>(null);

  const isScheduleRunning = (id: string) =>
    runningScheduleIds?.has(id) || localRunningId === id;

  const activeRunningId = localRunningId ?? (runningScheduleIds && runningScheduleIds.size > 0
    ? [...runningScheduleIds][0] ?? null
    : null);

  const handleRun = async (id: string) => {
    setLocalRunningId(id);
    try {
      await onRun(id);
    } finally {
      setLocalRunningId(null);
    }
  };

  const formProps = {
    projects,
    activeProjectId,
    projectRoot,
    coworkWorkspaceFolder,
    permissionMode,
    onPickFolder,
    onSetPermissionMode,
    onCreateWithAgent: () => {
      setFormDialog(null);
      onCreateWithAgent();
    },
  };

  const handleSave = (input: ScheduleInput) => {
    onSave(input);
    setFormDialog(null);
  };

  const handleDeleteConfirm = () => {
    if (!deleteId) return;
    onDelete(deleteId);
    setDeleteId(null);
  };

  useEffect(() => {
    if (formDialog?.mode !== 'edit') return;
    const updated = schedules.find((s) => s.id === formDialog.schedule.id);
    if (updated && updated !== formDialog.schedule) {
      setFormDialog({ mode: 'edit', schedule: updated });
    }
  }, [schedules, formDialog]);

  const editingSchedule = formDialog?.mode === 'edit' ? formDialog.schedule : null;

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[#121214] text-white">
      <header className="shrink-0 border-b border-white/[0.06] px-8 py-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold m-0 tracking-tight">Scheduled</h1>
            <p className="text-sm text-muted-foreground m-0 mt-1">
              {schedules.length} task{schedules.length !== 1 ? 's' : ''} · global schedules (can link to a project)
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setFormDialog({ mode: 'create' })}>
            <Plus className="h-4 w-4 mr-1.5" />
            New schedule
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto min-h-0 px-8 py-6">
        {schedules.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.04] border border-white/[0.06] mb-4">
              <Clock className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium m-0">No scheduled tasks yet</p>
            <p className="text-xs text-muted-foreground m-0 mt-1 max-w-sm">
              Set up recurring instructions so the agent can run them on a schedule — daily reports, weekly reviews, and more.
            </p>
            <Button variant="primary" size="sm" className="mt-5" onClick={() => setFormDialog({ mode: 'create' })}>
              <Plus className="h-4 w-4 mr-1.5" />
              New schedule
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {schedules.map((s) => {
              const project = projects.find((p) => p.id === s.coworkProjectId);
              return (
                <div
                  key={s.id}
                  className="group relative rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 hover:bg-white/[0.04] hover:border-white/[0.1] transition cursor-pointer"
                  onClick={() => onSelectSchedule(s.id)}
                  onKeyDown={(e) => e.key === 'Enter' && onSelectSchedule(s.id)}
                  role="button"
                  tabIndex={0}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6366f1]/15 shrink-0">
                      <Clock className="h-5 w-5 text-[#a5b4fc]" />
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); void handleRun(s.id); }}
                        disabled={isScheduleRunning(s.id)}
                        className="p-1.5 rounded-lg hover:bg-[#6366f1]/15 text-[#a5b4fc] hover:text-[#c7d2fe] bg-transparent border-0 cursor-pointer disabled:opacity-50"
                        title="Run now"
                      >
                        {isScheduleRunning(s.id) || s.lastRunStatus === 'running'
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <Play className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setFormDialog({ mode: 'edit', schedule: s }); }}
                        className="p-1.5 rounded-lg hover:bg-white/[0.08] text-muted-foreground hover:text-white bg-transparent border-0 cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setDeleteId(s.id); }}
                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400 bg-transparent border-0 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <h3 className="text-sm font-semibold m-0 mt-3 truncate">{s.name}</h3>
                  {s.description && (
                    <p className="text-xs text-muted-foreground m-0 mt-1 line-clamp-2">{s.description}</p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#a5b4fc]">
                      <Clock className="h-3 w-3" />
                      {frequencyLabel(s.frequency)}
                    </span>
                    {s.createdWith === 'agent' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] text-muted-foreground">
                        <Bot className="h-3 w-3" />
                        Agent
                      </span>
                    )}
                    {!s.enabled && (
                      <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] text-muted-foreground">
                        Paused
                      </span>
                    )}
                  </div>

                  <ScheduleRunOutput schedule={s} compact />

                  <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span className="truncate">{project?.name ?? 'Default folder'}</span>
                    <span>{formatDate(s.updatedAt || s.createdAt)}</span>
                  </div>

                  {s.frequency === 'manual' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full mt-3"
                      disabled={isScheduleRunning(s.id)}
                      onClick={(e) => { e.stopPropagation(); void handleRun(s.id); }}
                    >
                      {isScheduleRunning(s.id)
                        ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Running…</>
                        : <><Play className="h-3.5 w-3.5 mr-1.5" /> Run now</>}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={formDialog !== null} onOpenChange={(o) => !o && setFormDialog(null)}>
        <DialogContent className="max-w-md bg-[#1c1c22] border-white/[0.08] text-white max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{formDialog?.mode === 'edit' ? 'Edit schedule' : 'New schedule'}</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {formDialog?.mode === 'edit'
                ? 'Update when and what the agent should run automatically.'
                : 'Configure when and what the agent should run automatically.'}
            </DialogDescription>
          </DialogHeader>
          <CreateScheduleForm
            {...formProps}
            schedule={editingSchedule}
            onSave={handleSave}
            onRun={(id) => { void handleRun(id); }}
            runningScheduleId={activeRunningId}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogContent className="max-w-sm bg-[#1c1c22] border-white/[0.08] text-white">
          <DialogHeader>
            <DialogTitle>Delete schedule?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              This permanently removes the scheduled task. It will no longer run automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="primary" className="bg-red-600 hover:bg-red-700" onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}