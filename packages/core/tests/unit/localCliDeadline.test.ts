import { afterEach, expect, it, vi } from 'vitest';
import { startCliDeadline } from '../../../../apps/desktop/src/main/localAgents/deadline.js';

afterEach(() => vi.useRealTimers());

it('pauses the work budget while a user prompt is open and resumes the remaining time', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const expired = vi.fn();
  const deadline = startCliDeadline(expired);

  vi.advanceTimersByTime(120_000);
  deadline.setWaiting(true);
  vi.advanceTimersByTime(240_000);
  expect(expired).not.toHaveBeenCalled();

  deadline.setWaiting(false);
  vi.advanceTimersByTime(59_999);
  expect(expired).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(expired).toHaveBeenCalledExactlyOnceWith('working');
});

it('expires an unanswered prompt and clears the timer on disposal', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const expired = vi.fn();
  const deadline = startCliDeadline(expired);
  deadline.setWaiting(true);

  vi.advanceTimersByTime(599_999);
  deadline.setWaiting(true);
  expect(expired).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(expired).toHaveBeenCalledExactlyOnceWith('waiting');

  const disposed = startCliDeadline(expired);
  disposed.setWaiting(true);
  disposed.dispose();
  disposed.setWaiting(false);
  vi.advanceTimersByTime(600_000);
  expect(expired).toHaveBeenCalledTimes(1);
});
