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
    // Push into the bucket rather than copying it: copying made grouping quadratic, which an
    // imported history of thousands of chats turns into a visible delay on every refresh.
    const bucket = buckets.get(label);
    if (bucket) bucket.push(item);
    else buckets.set(label, [item]);
  }
  return ORDER.filter(l => buckets.has(l)).map(label => ({
    label,
    items: [...buckets.get(label)!].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
  }));
}

export interface Flagged extends Dated {
  name: string;
  pinned?: boolean;
  archived?: boolean;
}

export interface SessionPartition<T> {
  /** Pinned chats, newest first. */
  pinned: T[];
  /** Everything else, grouped by date. */
  groups: SessionGroup<T>[];
  /** Archived chats, newest first (shown on demand). */
  archived: T[];
}

const newestFirst = <T extends Dated>(a: T, b: T) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

/**
 * Splits chats into Pinned, date groups and Archived. The open chat is never hidden: if it is
 * archived it stays in its normal place until you leave it, so the list never loses what you're in.
 */
export function partitionSessions<T extends Flagged>(items: T[], activeName: string | undefined, now = new Date()): SessionPartition<T> {
  const hidden = (item: T) => !!item.archived && item.name !== activeName;
  const visible = items.filter(item => !hidden(item));
  return {
    pinned: visible.filter(item => item.pinned).sort(newestFirst),
    groups: groupByDate(visible.filter(item => !item.pinned), now),
    archived: items.filter(hidden).sort(newestFirst),
  };
}
