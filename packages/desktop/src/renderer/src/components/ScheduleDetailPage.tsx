import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  SkipForward,
  Clock,
  Folder,
  Hand,
  Flame,
  Pencil,
  Play,
  Trash2,
} from 'lucide-react';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@lablnet/ui';
import { frequencyLabel } from '@agentbuild/core/utils/scheduleFrequency.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask, ScheduleRun } from '@agentbuild/core/types/schedule.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../../../shared/types/workspace.js';
import { CreateScheduleForm } from './CreateScheduleForm.js';

interface ScheduleDetailPageProps {
  schedule: ScheduledTask;
  runs: ScheduleRun[];
  runsLoading: boolean;
  running: boolean;
  error: string | null;
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onBack: () => void;
  onRun: () => Promise<void>;
  onSave: (input: ScheduleInput) => void;
  onDelete: (id: string) => void;
  onViewRun: (runId: string) => Promise<void>;
  onRefreshRuns: () => void;
  onPickFolder: () => void;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

export function formatHistoryTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  if (date.toDateString() === now.toDateString()) return `today at ${time}`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `yesterday at ${time}`;

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function permissionLabel(mode?: PermissionMode): string {
  if (mode === 'act') return 'Always allowed';
  return 'Ask before acting';
}

function runStatusIcon(status: ScheduleRun['status']) {
  switch (status) {
    case 'success':
      return { icon: CheckCircle2, className: 'text-emerald-400' };
    case 'error':
      return { icon: AlertCircle, className: 'text-red-400' };
    case 'running':
      return { icon: Loader2, className: 'text-[#a5b4fc] animate-spin' };
    case 'skipped':
      return { icon: SkipForward, className: 'text-amber-400' };
    default:
      return { icon: Clock, className: 'text-muted-foreground' };
  }
}

function folderDisplay(workDir: string | undefined, project?: CoworkProject): string {
  if (workDir) {
    const parts = workDir.split(/[/\\]/).filter(Boolean);
    return parts[parts.length - 1] ?? workDir;
  }
  return project?.name ?? 'Default folder';
}

export function ScheduleDetailPage({
  schedule,
  runs,
  runsLoading,
  running,
  error,
  projects,
  activeProjectId,
  projectRoot,
  coworkWorkspaceFolder,
  permissionMode,
  onBack,
  onRun,
  onSave,
  onDelete,
  onViewRun,
  onRefreshRuns,
  onPickFolder,
  onSetPermissionMode,
  onCreateWithAgent,
}: ScheduleDetailPageProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [viewingRunId, setViewingRunId] = useState<string | null>(null);

  const project = projects.find((p) => p.id === schedule.coworkProjectId);

  useEffect(() => {
    onRefreshRuns();
  }, [schedule.lastRunAt, schedule.lastRunStatus, onRefreshRuns]);

  const handleRun = async () => {
    try {
      await onRun();
    } finally {
      onRefreshRuns();
    }
  };

  const handleViewRun = async (runId: string) => {
    setViewingRunId(runId);
    try {
      await onViewRun(runId);
    } finally {
      setViewingRunId(null);
    }
  };

  const handleDeleteConfirm = () => {
    onDelete(schedule.id);
    setDeleteOpen(false);
    onBack();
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
      setEditOpen(false);
      onCreateWithAgent();
    },
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[#121214] text-white">
      <header className="shrink-0 border-b border-white/[0.06] px-8 py-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-white bg-transparent border-0 cursor-pointer p-0 mb-4"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to schedules
        </button>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl font-semibold m-0 tracking-tight truncate">{schedule.name}</h1>
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-medium',
                  schedule.enabled
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-white/[0.06] text-muted-foreground'
                )}
              >
                {schedule.enabled ? 'Active' : 'Paused'}
              </span>
            </div>
            {schedule.description && (
              <p className="text-sm text-muted-foreground m-0 mt-1">{schedule.description}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              disabled={running}
              onClick={() => void handleRun()}
            >
              {running
                ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Running…</>
                : <><Play className="h-4 w-4 mr-1.5" /> Run</>}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4 mr-1.5" />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-red-400 hover:text-red-300"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3">
            <p className="text-xs text-red-300 m-0">{error}</p>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto min-h-0 px-8 py-6 space-y-8">
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground m-0 mb-3">
            History
          </h2>
          {runsLoading && runs.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading runs…
            </div>
          ) : runs.length === 0 ? (
            <p className="text-sm text-muted-foreground m-0 py-2">
              No runs yet. Click <strong className="text-white font-medium">Run</strong> to execute this schedule.
            </p>
          ) : (
            <ul className="m-0 p-0 list-none space-y-1">
              {runs.map((run) => {
                const meta = runStatusIcon(run.status);
                const Icon = meta.icon;
                const isRunning = run.status === 'running';
                const clickable = !!run.sessionName;
                return (
                  <li key={run.id}>
                    <button
                      type="button"
                      disabled={!clickable || viewingRunId === run.id}
                      onClick={() => void handleViewRun(run.id)}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left border-0 transition',
                        isRunning && 'bg-[#6366f1]/10 border border-[#6366f1]/20 hover:bg-[#6366f1]/15 cursor-pointer',
                        clickable && !isRunning && 'bg-transparent hover:bg-white/[0.04] cursor-pointer',
                        !clickable && 'bg-transparent cursor-default opacity-70'
                      )}
                    >
                      <span className="flex items-center gap-2 text-sm min-w-0">
                        <Icon className={cn('h-4 w-4 shrink-0', meta.className)} />
                        <span>{formatHistoryTime(run.startedAt)}</span>
                        {isRunning && (
                          <span className="text-[10px] text-[#a5b4fc] font-medium">View live</span>
                        )}
                      </span>
                      {viewingRunId === run.id && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0" />
                      )}
                      {run.status === 'error' && run.error && (
                        <span className="text-[10px] text-red-400 truncate max-w-[40%]">{run.error}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground m-0 mb-3">
            Instructions
          </h2>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
            <p className="text-sm text-[#d1d1d6] m-0 whitespace-pre-wrap leading-relaxed">
              {schedule.prompt}
            </p>
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground m-0 mb-3">
            Folders
          </h2>
          <div className="flex items-center gap-2 text-sm text-[#d1d1d6]">
            <Folder className="h-4 w-4 text-muted-foreground shrink-0" />
            <span>{folderDisplay(schedule.workDir, project)}</span>
            {schedule.workDir && (
              <span className="text-xs text-muted-foreground truncate">{schedule.workDir}</span>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground m-0 mb-3">
            Repeats
          </h2>
          <div className="flex items-center gap-2 text-sm text-[#d1d1d6]">
            <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
            <span>{frequencyLabel(schedule.frequency)}</span>
            {schedule.frequency === 'custom' && schedule.cron && (
              <span className="text-xs text-muted-foreground font-mono">{schedule.cron}</span>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground m-0 mb-3">
            Permissions
          </h2>
          <div className="flex items-center gap-2 text-sm text-[#d1d1d6]">
            {schedule.permissionMode === 'act'
              ? <Flame className="h-4 w-4 text-amber-400 shrink-0" />
              : <Hand className="h-4 w-4 text-muted-foreground shrink-0" />}
            <span>{permissionLabel(schedule.permissionMode)}</span>
          </div>
        </section>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md bg-[#1c1c22] border-white/[0.08] text-white max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit schedule</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Update when and what the agent should run automatically.
            </DialogDescription>
          </DialogHeader>
          <CreateScheduleForm
            {...formProps}
            schedule={schedule}
            onSave={(input) => {
              onSave(input);
              setEditOpen(false);
            }}
            onRun={() => void handleRun()}
            runningScheduleId={running ? schedule.id : null}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-sm bg-[#1c1c22] border-white/[0.08] text-white">
          <DialogHeader>
            <DialogTitle>Delete schedule?</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              This permanently removes &ldquo;{schedule.name}&rdquo;. It will no longer run automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="primary" className="bg-red-600 hover:bg-red-700" onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}