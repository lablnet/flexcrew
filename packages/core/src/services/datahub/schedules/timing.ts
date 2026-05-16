import type { DataHubSchedule } from '../../../types/datahubSchedule.js';

/** Build a cron expression from validated local-time controls rather than accepting arbitrary schedule code. */
export function dataHubScheduleCron(
  schedule: Pick<DataHubSchedule, 'frequency' | 'time' | 'weekday'>
): string {
  const [hour, minute] = schedule.time.split(':').map(Number);
  return `${minute} ${hour} * * ${schedule.frequency === 'weekly' ? schedule.weekday : schedule.frequency === 'weekdays' ? '1-5' : '*'}`;
}
/** Identify a local wall-clock minute so duplicate callbacks, restarts, and repeated DST minutes are deduplicated. */
export function dataHubScheduleSlot(timezone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}
