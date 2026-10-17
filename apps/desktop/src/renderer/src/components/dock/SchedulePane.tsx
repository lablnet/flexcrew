import { Clock, Plus } from 'lucide-react';
import { frequencyLabel } from '@flexcrew/core/utils/scheduleFrequency.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import { PanelAction, PanelEmpty, SidebarPanel } from '../workspace/sidebar/SidebarPanel.js';

/** Cowork's scheduled tasks: tap one to open the Schedule page, or make a new one. */
export function SchedulePane({ schedules, onNew, onOpen }: { schedules: ScheduledTask[]; onNew: () => void; onOpen: () => void }) {
  return (
    <SidebarPanel id="pane-schedule" title={`Scheduled (${schedules.length})`} subtitle="Tasks that run on their own"
      action={<PanelAction label="New" title="Create a scheduled task" icon={<Plus className="size-3" />} onClick={onNew} />}>
      {schedules.length === 0 ? (
        <PanelEmpty action={<PanelAction label="New schedule" icon={<Plus className="size-3" />} onClick={onNew} />}>No scheduled tasks yet.</PanelEmpty>
      ) : (
        <div className="space-y-2">
          {schedules.map(schedule => (
            <button key={schedule.id} type="button" onClick={onOpen}
              className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border-0 bg-white/[0.03] px-2.5 py-2 text-left transition hover:bg-white/[0.08]">
              <Clock className="size-3.5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-xs font-medium text-white">{schedule.name}</p>
                <p className="m-0 truncate text-2xs text-muted-foreground">{frequencyLabel(schedule.frequency)}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </SidebarPanel>
  );
}
