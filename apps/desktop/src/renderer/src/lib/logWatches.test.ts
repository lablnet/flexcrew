import { describe, expect, it } from 'vitest';
import type { LogWatchAlert } from '@flexcrew/core/services/server/logWatch/watchRules.js';
import type { LogWatchView } from '../../../shared/types/server.js';
import { alertPrompt, alertRow, machineOfAlert, openAlerts, timeAgo, watchRow, watchStatus } from './logWatches.js';

const NOW = new Date('2026-12-02T10:00:00Z');
const watch: LogWatchView = { id: 'watch-00000001', machineId: 'conn-0000000a', machine: 'Web box', source: 'nginx', kind: 'service', phrases: ['error'], everyMinutes: 15, enabled: true };
const alert: LogWatchAlert = { id: 'alert-00000001', watchId: 'watch-00000001', machine: 'Web box', source: 'nginx', at: '2026-12-02T09:55:00.000Z', matches: 2, lines: ['upstream timed out', 'see ```code```'] };

describe('log watches view', () => {
  it('says how long ago in short words', () => {
    expect(timeAgo('2026-12-02T09:59:50Z', NOW)).toBe('just now');
    expect(timeAgo('2026-12-02T09:55:00Z', NOW)).toBe('5 min ago');
    expect(timeAgo('2026-12-02T07:00:00Z', NOW)).toBe('3 h ago');
    expect(timeAgo('2026-11-28T10:00:00Z', NOW)).toBe('4 days ago');
  });

  it('shows paused, failing, checked and not yet checked watches', () => {
    expect(watchStatus({ ...watch, enabled: false, lastError: 'x' }, NOW)).toEqual({ text: 'Paused', tone: 'muted' });
    expect(watchStatus({ ...watch, lastError: 'Permission denied' }, NOW)).toEqual({ text: 'Last check failed: Permission denied', tone: 'warning' });
    expect(watchStatus({ ...watch, lastCheckedAt: '2026-12-02T09:50:00Z' }, NOW).text).toBe('Every 15 min · checked 10 min ago');
    expect(watchStatus(watch, NOW).text).toBe('Every 15 min · not checked yet');
  });

  it('lists open alerts and finds the machine of an alert while its watch exists', () => {
    const view = { watches: [watch], alerts: [alert, { ...alert, id: 'alert-00000002', dismissed: true }] };
    expect(openAlerts(view).map(a => a.id)).toEqual(['alert-00000001']);
    expect(machineOfAlert(view, alert)).toBe('conn-0000000a');
    expect(machineOfAlert({ watches: [], alerts: [alert] }, alert)).toBeNull();
  });

  it('writes a message for a new Server chat with the lines fenced longer than any backticks in them', () => {
    const text = alertPrompt(alert);
    expect(text).toContain('A log watch found 2 new log lines in nginx on Web box');
    expect(text).toContain('Use the server tools with machine "Web box"');
    expect(text).toContain('Do not change anything before telling me what you found.');
    expect(text).toContain('````\nupstream timed out\nsee ```code```\n````');
  });
});

describe('dialog rows', () => {
  it('say everything the dialog shows, so the component only draws it', () => {
    expect(alertRow({ ...alert, skipped: true }, NOW, true)).toEqual({
      title: 'Web box · nginx',
      detail: '2 matching lines · 5 min ago · more was written than one check reads',
      canLookInto: true,
      lookIntoTitle: 'Open a new chat with the alert in the message box',
      lines: 'upstream timed out\nsee ```code```',
    });
    expect(alertRow({ ...alert, matches: 1 }, NOW, false)).toMatchObject({ detail: '1 matching line · 5 min ago', lookIntoTitle: 'The watch was removed' });
    expect(watchRow({ ...watch, phrases: ['error', 'crit'], enabled: false }, NOW)).toEqual({
      title: 'Web box · nginx', phrases: 'Looks for “error”, “crit”', status: { text: 'Paused', tone: 'muted' }, toggleLabel: 'Resume', removeLabel: 'Remove the watch on nginx',
    });
  });
});
