import { describe, expect, it } from 'vitest';
import { wakeUpView } from './wakeUp.js';

const at = (iso: string) => new Date(iso).getTime();
const wakeUp = (dueAt: string, note = 'Check the deploy.') => ({ id: 'wake_1', dueAt, note });

describe('wakeUpView', () => {
  it('says how long until the agent continues', () => {
    const view = wakeUpView(wakeUp('2026-01-01T10:10:00Z'), at('2026-01-01T10:00:30Z'))!;
    expect(view.title).toMatch(/^FlexCrew will continue by itself in 10 minutes \(.+\)\.$/);
    expect(view.note).toBe('Check the deploy.');
  });

  it('rounds the last stretch to about a minute, also when it is overdue', () => {
    expect(wakeUpView(wakeUp('2026-01-01T10:00:40Z'), at('2026-01-01T10:00:00Z'))!.title).toContain('in about a minute');
    expect(wakeUpView(wakeUp('2026-01-01T10:00:00Z'), at('2026-01-01T10:05:00Z'))!.title).toContain('in about a minute');
  });

  it('shortens a long note to one line and keeps the full text', () => {
    const note = `first line\n${'x'.repeat(300)}`;
    const view = wakeUpView(wakeUp('2026-01-01T10:10:00Z', note), at('2026-01-01T10:00:00Z'))!;
    expect(view.note.length).toBe(120);
    expect(view.note.startsWith('first line x')).toBe(true);
    expect(view.fullNote).toBe(note);
  });

  it('shows nothing without a wake-up or with a time it cannot read', () => {
    expect(wakeUpView(null, 0)).toBeNull();
    expect(wakeUpView(undefined, 0)).toBeNull();
    expect(wakeUpView(wakeUp('not a time'), 0)).toBeNull();
  });
});
