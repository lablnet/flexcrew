import { formatDate } from '@flexcrew/core/utils/dateTime.js';
import { dataHubScheduleLabel } from '../../lib/dataHubScheduleFormat.js';
import { frequencyLabel } from '@flexcrew/core/utils/scheduleFrequency.js';
import { useState } from 'react';
import { Clock } from 'lucide-react';
import { ScheduleCardActions } from './ScheduleCardActions.js';
import { DataHubScheduleDeleteDialog } from './DataHubScheduleDeleteDialog.js';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';
import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import type { useDataHubSchedules } from '../../hooks/useDataHubSchedules.js';
import { DataHubScheduleDialog } from '../datahub/DataHubScheduleDialog.js';

/** Project canonical DataHub definitions into the global schedule catalog without copying tasks or registering timers. */
export function DataHubScheduledTasks({
  state,
}: {
  state: ReturnType<typeof useDataHubSchedules>;
}) {
  const [editing, setEditing] = useState<{ id: string; template: ExtractionTemplate } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  /** Retrieve the saved template for the shared editor, preserving its original browser-session ownership. */
  const edit = async (schedule: DataHubSchedule) => {
    setLoading(schedule.id);
    setError('');
    try {
      const template = await window.agentApi.getDataHubTemplate(schedule.templateId);
      if (!template) throw new Error('The saved template was deleted.');
      setEditing({ id: schedule.id, template });
    } catch (error) {
      setError(String(error));
    } finally {
      setLoading(null);
    }
  };
  /** Request one run through the existing scheduler and report rejected queue requests on the catalog. */
  const run = async (item: DataHubSchedule) => {
    setRequesting(item.id);
    setError('');
    try {
      await window.agentApi.runDataHubSchedule(item.sessionName, item.id);
    } catch (error) {
      setError(String(error));
    } finally {
      setRequesting(null);
    }
  };
  const deleting = state.schedules.find((item) => item.id === deleteId);
  const schedule = state.schedules.find((item) => item.id === editing?.id);
  return (
    <>
      {error && (
        <p role="alert" className="text-red-300 col-span-full">
          {error}
        </p>
      )}
      {state.schedules.map((item) => {
        const pending = state.pendingIds.includes(item.id) || requesting === item.id;
        return (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            aria-label={`Manage schedule ${item.name}`}
            aria-disabled={loading === item.id}
            onClick={() => {
              if (loading !== item.id) void edit(item);
            }}
            onKeyDown={(event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === 'Enter' || event.key === ' ')
              ) {
                event.preventDefault();
                if (loading !== item.id) void edit(item);
              }
            }}
            className="group relative rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 hover:bg-white/[0.04] hover:border-white/[0.1] transition cursor-pointer text-white"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6366f1]/15 shrink-0">
                <Clock className="h-5 w-5 text-[#a5b4fc]" />
              </div>
              <ScheduleCardActions
                name={item.name}
                running={pending}
                disabled={pending || loading === item.id}
                onRun={() => void run(item)}
                onEdit={() => void edit(item)}
                onDelete={() => setDeleteId(item.id)}
              />
            </div>
            <h3 className="text-sm font-semibold m-0 mt-3 truncate">{item.name}</h3>
            <p className="text-xs text-muted-foreground m-0 mt-1">{dataHubScheduleLabel(item)}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#a5b4fc]">
                <Clock className="h-3 w-3" />
                {frequencyLabel(item.frequency)}
              </span>
              <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] text-muted-foreground">
                DataHub · Template
              </span>
              {!item.enabled && (
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] text-muted-foreground">
                  Paused
                </span>
              )}
            </div>
            <p role="status" className="mt-3 text-xs text-muted-foreground break-words">
              {pending
                ? 'Queued / running…'
                : item.lastMessage || 'Not run yet — use Run to execute manually'}
            </p>
            <div className="mt-3 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>{pending ? 'Running' : item.lastStatus}</span>
              <span>{formatDate(item.updatedAt)}</span>
            </div>
          </div>
        );
      })}
      {deleting && (
        <DataHubScheduleDeleteDialog
          schedule={deleting}
          pending={state.pendingIds.includes(deleting.id)}
          onClose={() => setDeleteId(null)}
        />
      )}
      {editing && schedule && (
        <DataHubScheduleDialog
          key={schedule.id}
          template={editing.template}
          schedule={schedule}
          pending={state.pendingIds.includes(schedule.id)}
          sessionName={schedule.sessionName}
          allowSessionRebind={false}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
