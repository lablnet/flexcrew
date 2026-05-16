import { formatDateTime } from '@flexcrew/core/utils/dateTime.js';
import { CheckCircle2, AlertCircle, Loader2, SkipForward, Play } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';

interface ScheduleRunOutputProps {
  schedule: ScheduledTask;
  compact?: boolean;
}

function statusMeta(status?: ScheduledTask['lastRunStatus']) {
  switch (status) {
    case 'success':
      return { label: 'Success', icon: CheckCircle2, className: 'text-emerald-400' };
    case 'error':
      return { label: 'Failed', icon: AlertCircle, className: 'text-red-400' };
    case 'running':
      return { label: 'Running', icon: Loader2, className: 'text-[#a5b4fc] animate-spin' };
    case 'skipped':
      return { label: 'Skipped', icon: SkipForward, className: 'text-amber-400' };
    default:
      return { label: 'Not run yet', icon: Play, className: 'text-muted-foreground' };
  }
}

export function ScheduleRunOutput({ schedule, compact = false }: ScheduleRunOutputProps) {
  const meta = statusMeta(schedule.lastRunStatus);

  if (!schedule.lastRunAt && compact) {
    return (
      <p className="text-[10px] text-muted-foreground/70 m-0 mt-2 italic">
        Not run yet — use Run to execute manually
      </p>
    );
  }

  if (!schedule.lastRunAt) {
    return (
      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <p className="text-xs text-muted-foreground m-0">
          This schedule has not been run yet. Click{' '}
          <strong className="text-white font-medium">Run now</strong> to execute it and see output
          here.
        </p>
      </div>
    );
  }

  if (compact) {
    return (
      <div className="mt-2 space-y-1">
        <div className={cn('flex items-center gap-1.5 text-[10px] font-medium', meta.className)}>
          <meta.icon className="h-3 w-3 shrink-0" />
          <span>{meta.label}</span>
          <span className="text-muted-foreground font-normal">
            · {formatDateTime(schedule.lastRunAt, { includeYear: false, showTimeZone: true })}
          </span>
        </div>
        {schedule.lastRunSummary && schedule.lastRunStatus !== 'running' && (
          <p className="text-[10px] text-muted-foreground m-0 line-clamp-2">
            {schedule.lastRunSummary}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className={cn('flex items-center gap-1.5 text-xs font-medium', meta.className)}>
          <meta.icon
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              schedule.lastRunStatus === 'running' && 'animate-spin'
            )}
          />
          <span>{meta.label}</span>
        </div>
        <span className="text-[10px] text-muted-foreground shrink-0">
          {formatDateTime(schedule.lastRunAt, { includeYear: false, showTimeZone: true })}
          {schedule.lastRunDurationMs != null && schedule.lastRunStatus !== 'running' && (
            <> · {(schedule.lastRunDurationMs / 1000).toFixed(1)}s</>
          )}
        </span>
      </div>
      {schedule.lastRunSummary && (
        <div className="rounded-lg bg-black/20 border border-white/[0.04] px-3 py-2 max-h-40 overflow-y-auto">
          <p className="text-xs text-[#d1d1d6] m-0 whitespace-pre-wrap break-words leading-relaxed">
            {schedule.lastRunSummary}
          </p>
        </div>
      )}
    </div>
  );
}
