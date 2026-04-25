import type { ScheduleFrequency } from '../types/schedule.js';

/**
 * Convert a schedule frequency preset to a cron expression.
 * Manual schedules return an empty string (not auto-run).
 */
export function frequencyToCron(frequency: ScheduleFrequency, customCron?: string): string {
  switch (frequency) {
    case 'hourly':
      return '0 * * * *';
    case 'daily':
      return '0 9 * * *';
    case 'weekdays':
      return '0 9 * * 1-5';
    case 'weekly':
      return '0 9 * * 0';
    case 'custom':
      return (customCron ?? '').trim();
    case 'manual':
    default:
      return '';
  }
}

/** Human-readable label for a frequency preset. */
export function frequencyLabel(frequency: ScheduleFrequency): string {
  switch (frequency) {
    case 'manual': return 'Manual';
    case 'hourly': return 'Hourly';
    case 'daily': return 'Daily';
    case 'weekdays': return 'Weekdays';
    case 'weekly': return 'Weekly';
    case 'custom': return 'Custom';
    default: return frequency;
  }
}