import type { DataHubSchedule } from '@flexcrew/core/types/datahubSchedule.js';
import { frequencyLabel } from '@flexcrew/core/utils/scheduleFrequency.js';

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Reuse the existing frequency labels without coupling presentation to cron calculation. */
export function dataHubScheduleLabel(
  schedule: Pick<DataHubSchedule, 'frequency' | 'time' | 'timezone' | 'weekday'>
): string {
  const day = schedule.frequency === 'weekly' ? ` · ${WEEKDAYS[schedule.weekday]}` : '';
  return `${frequencyLabel(schedule.frequency)}${day} · ${schedule.time} · ${schedule.timezone}`;
}
