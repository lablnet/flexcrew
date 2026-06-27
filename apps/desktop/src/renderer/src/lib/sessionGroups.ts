export interface Dated { updatedAt: string }
export interface SessionGroup<T> { label: string; items: T[] }

const DAY = 86_400_000;

/** Calendar-day bucket label relative to `now` (local time). Unparseable dates fall into "Older". */
export function bucketLabel(updatedAt: string, now: Date): string {
  const time = Date.parse(updatedAt);
  if (Number.isNaN(time)) return 'Older';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const age = startOfToday - new Date(new Date(time).getFullYear(), new Date(time).getMonth(), new Date(time).getDate()).getTime();
  if (age <= 0) return 'Today';
  if (age <= DAY) return 'Yesterday';
  if (age <= 7 * DAY) return 'Previous 7 days';
  if (age <= 30 * DAY) return 'Previous 30 days';
  return 'Older';
}

const ORDER = ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older'];

/**
 * Groups items under Today / Yesterday / Previous 7 days / Previous 30 days / Older,
 * newest first inside each group. Empty groups are omitted.
 */
export function groupByDate<T extends Dated>(items: T[], now = new Date()): SessionGroup<T>[] {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const label = bucketLabel(item.updatedAt, now);
    buckets.set(label, [...(buckets.get(label) ?? []), item]);
  }
  return ORDER.filter(l => buckets.has(l)).map(label => ({
    label,
    items: [...buckets.get(label)!].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
  }));
}
