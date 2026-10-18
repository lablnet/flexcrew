/**
 * What the Log watches dialog shows, as pure rules: a watch's status line, which alerts are still
 * open, and the message a "Look into it" puts in a new chat's message box (never sent).
 */
import type { LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';
import type { LogWatchView, LogWatchesView } from '../../../shared/types/server.js';

/** `5 min ago`, `3 h ago`, `2 days ago`, or `just now`. */
export function timeAgo(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/** One line under a watch: paused, failing, when it last looked, or not yet. */
export function watchStatus(watch: LogWatchView, now: Date): { text: string; tone: 'muted' | 'warning' } {
  if (!watch.enabled) return { text: 'Paused', tone: 'muted' };
  if (watch.lastError) return { text: `Last check failed: ${watch.lastError}`, tone: 'warning' };
  if (watch.lastCheckedAt) return { text: `Every ${watch.everyMinutes} min · checked ${timeAgo(watch.lastCheckedAt, now)}`, tone: 'muted' };
  return { text: `Every ${watch.everyMinutes} min · not checked yet`, tone: 'muted' };
}

/** Alerts the user has not dismissed, newest first (the host sends them newest first). */
export function openAlerts(view: LogWatchesView): LogWatchAlert[] {
  return view.alerts.filter(alert => !alert.dismissed);
}

/** The machine an alert's watch is on, or null when the watch was removed since. */
export function machineOfAlert(view: LogWatchesView, alert: LogWatchAlert): string | null {
  return view.watches.find(watch => watch.id === alert.watchId)?.machineId ?? null;
}

/**
 * The message for a new chat about an alert, naming the machine the server tools should use. The log lines came from the machine, so they
 * are fenced as quoted data (the fence is longer than any backtick run in them).
 */
export function alertPrompt(alert: LogWatchAlert): string {
  const lines = alert.lines.join('\n');
  const longest = Math.max(2, ...Array.from(lines.matchAll(/`+/g), match => match[0].length));
  const fence = '`'.repeat(longest + 1);
  const count = `${alert.matches} new log line${alert.matches === 1 ? '' : 's'}`;
  return `A log watch found ${count} in ${alert.source} on ${alert.machine} at ${alert.at}. Use the server tools with machine "${alert.machine}" to find out what caused it and whether anything needs fixing. Do not change anything before telling me what you found.\n\nThe matching lines (from the machine):\n${fence}\n${lines}\n${fence}`;
}

/** What one alert row says. */
export interface AlertRow {
  title: string;
  detail: string;
  /** The watch still exists, so its machine can be looked into. */
  canLookInto: boolean;
  lookIntoTitle: string;
  lines: string;
}

export function alertRow(alert: LogWatchAlert, now: Date, canLookInto: boolean): AlertRow {
  const count = `${alert.matches} matching line${alert.matches === 1 ? '' : 's'}`;
  return {
    title: `${alert.machine} · ${alert.source}`,
    detail: [count, timeAgo(alert.at, now), alert.skipped ? 'more was written than one check reads' : ''].filter(Boolean).join(' · '),
    canLookInto,
    lookIntoTitle: canLookInto ? 'Open a new chat with the alert in the message box' : 'The watch was removed',
    lines: alert.lines.join('\n'),
  };
}

/** What one watch row says. */
export interface WatchRow {
  title: string;
  phrases: string;
  status: { text: string; tone: 'muted' | 'warning' };
  toggleLabel: 'Pause' | 'Resume';
  removeLabel: string;
}

export function watchRow(watch: LogWatchView, now: Date): WatchRow {
  return {
    title: `${watch.machine} · ${watch.source}`,
    phrases: `Looks for ${watch.phrases.map(phrase => `“${phrase}”`).join(', ')}`,
    status: watchStatus(watch, now),
    toggleLabel: watch.enabled ? 'Pause' : 'Resume',
    removeLabel: `Remove the watch on ${watch.source}`,
  };
}
