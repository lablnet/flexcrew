import type { AppLogEntry, AppLogKind } from '../../types/appControl.js';
import { truncateText } from './pageContent.js';

const DEFAULT_READ_LIMIT = 50;

/** Bounded buffer of an app's console and network entries: oldest entries drop first, long ones are cut. */
export class LogBuffer {
  private entries: AppLogEntry[] = [];

  constructor(
    private readonly limits: { maxEntries: number; maxEntryChars: number },
    private readonly now: () => number
  ) {}

  add(entry: Omit<AppLogEntry, 'at'>): void {
    this.entries.push({ ...entry, text: truncateText(entry.text, this.limits.maxEntryChars), at: this.now() });
    const overflow = this.entries.length - this.limits.maxEntries;
    if (overflow > 0) this.entries.splice(0, overflow);
  }

  /** The most recent entries of one kind, newest last. */
  recent(kind: AppLogKind, limit = DEFAULT_READ_LIMIT): AppLogEntry[] {
    const bounded = Math.max(1, Math.min(limit, this.limits.maxEntries));
    return this.entries.filter((entry) => entry.kind === kind).slice(-bounded);
  }

  clear(kind: AppLogKind): void {
    this.entries = this.entries.filter((entry) => entry.kind !== kind);
  }
}
