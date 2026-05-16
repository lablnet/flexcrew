import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatDate,
  formatDateTime,
  formatRelativeDateTime,
  formatRelativeTime,
} from '@flexcrew/core/utils/dateTime.js';
import { formatHistoryTime } from '../src/renderer/src/lib/scheduleFormat.js';
import { dataHubScheduleLabel } from '../src/renderer/src/lib/dataHubScheduleFormat.js';

test('missing and invalid timestamps have one consistent fallback', () => {
  for (const value of [null, undefined, '', 'invalid', new Date(NaN)]) {
    assert.equal(formatDate(value), '—');
    assert.equal(formatDateTime(value), '—');
    assert.equal(formatRelativeDateTime(value), '—');
    assert.equal(formatRelativeTime(value), '—');
  }
});

test('date formatting respects the selected timezone across midnight', () => {
  const value = '2026-11-06T21:30:00Z';
  assert.equal(formatDate(value, { timeZone: 'UTC', locale: 'en-US' }), 'Nov 6, 2026');
  assert.equal(formatDate(value, { timeZone: 'Asia/Karachi', locale: 'en-US' }), 'Nov 7, 2026');
  assert.equal(
    formatDate(value, { timeZone: 'UTC', locale: 'en-US', includeYear: false }),
    'Nov 6'
  );
  assert.match(
    formatDateTime(value, { timeZone: 'UTC', locale: 'en-US', showTimeZone: true }),
    /UTC/
  );
});

test('relative calendar labels handle year rollover and elapsed time', () => {
  const now = new Date(2026, 0, 1, 10, 30);
  assert.match(formatRelativeDateTime(new Date(2026, 0, 1, 9), now), /^today at /);
  assert.match(formatRelativeDateTime(new Date(2025, 11, 31, 23), now), /^yesterday at /);
  assert.match(formatRelativeDateTime(new Date(2025, 11, 29), now), /2025/);
  assert.equal(formatRelativeTime(new Date(now.getTime() - 5 * 60_000), now), '5m ago');
  assert.equal(formatRelativeTime(new Date(now.getTime() - 2 * 3_600_000), now), '2h ago');
  assert.equal(formatHistoryTime, formatRelativeDateTime);
});

test('timezone formatting follows DST and does not mutate input dates', () => {
  const before = new Date('2026-03-08T06:30:00Z');
  const after = new Date('2026-03-08T07:30:00Z');
  const original = before.getTime();
  const options = { locale: 'en-US', timeZone: 'America/New_York', showTimeZone: true };
  assert.match(formatDateTime(before, options), /1:30.*EST/);
  assert.match(formatDateTime(after, options), /3:30.*EDT/);
  assert.equal(before.getTime(), original);
});

test('DataHub labels share the frequency and weekday wording', () => {
  const base = {
    frequency: 'weekly' as const,
    time: '09:00',
    timezone: 'Asia/Karachi',
    weekday: 1,
  };
  assert.equal(dataHubScheduleLabel(base), 'Weekly · Monday · 09:00 · Asia/Karachi');
  assert.equal(
    dataHubScheduleLabel({ ...base, frequency: 'weekdays' }),
    'Weekdays · 09:00 · Asia/Karachi'
  );
});
