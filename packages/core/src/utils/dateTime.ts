export interface DateFormatOptions {
  includeYear?: boolean;
  timeZone?: string;
  showTimeZone?: boolean;
  locale?: string;
}

type DateValue = string | Date | null | undefined;
const MISSING_DATE = '—';

function parseDate(value: DateValue): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Display formatting only: scheduling and persisted timestamps remain in core services. */
export function formatDate(value: DateValue, options: DateFormatOptions = {}): string {
  const date = parseDate(value);
  if (!date) return MISSING_DATE;
  return new Intl.DateTimeFormat(options.locale, {
    month: 'short',
    day: 'numeric',
    year: options.includeYear === false ? undefined : 'numeric',
    timeZone: options.timeZone,
  }).format(date);
}

/** Use an explicit timezone for scheduled runs, or the viewer's local timezone otherwise. */
export function formatDateTime(value: DateValue, options: DateFormatOptions = {}): string {
  const date = parseDate(value);
  if (!date) return MISSING_DATE;
  return new Intl.DateTimeFormat(options.locale, {
    month: 'short',
    day: 'numeric',
    year: options.includeYear === false ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: options.timeZone,
    timeZoneName: options.showTimeZone ? 'short' : undefined,
  }).format(date);
}

/** Calendar-relative labels use the viewer's local day, including DST boundaries. */
export function formatRelativeDateTime(value: DateValue, now = new Date()): string {
  const date = parseDate(value);
  if (!date) return MISSING_DATE;
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return `today at ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `yesterday at ${time}`;
  return formatDateTime(date, { includeYear: date.getFullYear() !== now.getFullYear() });
}

/** Compact elapsed-time labels for session lists. */
export function formatRelativeTime(value: DateValue, now = new Date()): string {
  const date = parseDate(value);
  if (!date) return MISSING_DATE;
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(date, { includeYear: date.getFullYear() !== now.getFullYear() });
}

/**
 * Normalizes input date strings (ISO YYYY-MM-DD, or DD/MM/YYYY, or MM/DD/YYYY) to standard ISO YYYY-MM-DD.
 */
export function parseFormattedDate(
  value: string,
  format: 'iso' | 'day-first' | 'month-first' = 'iso'
): string {
  const trimmed = value.trim();
  if (format === 'iso') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      throw new Error('Use a valid YYYY-MM-DD date.');
    }
    return trimmed;
  }

  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (!match) throw new Error('Date must match the selected date format.');
  const [, first, second, year] = match;
  const [day, month] = format === 'day-first' ? [first, second] : [second, first];
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}
