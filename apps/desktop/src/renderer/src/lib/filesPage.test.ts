import { describe, expect, it } from 'vitest';
import { leaveDecision, leavesOnEscape, unsavedChangesText } from './filesPage.js';

const key = (target: unknown, extra: Partial<{ key: string; defaultPrevented: boolean }> = {}) =>
  ({ key: 'Escape', defaultPrevented: false, target: target as EventTarget, ...extra });
const inside = (selector: string | null) => ({ closest: (wanted: string) => (wanted === selector ? {} : null) });

describe('leaving the Files page', () => {
  it('leaves at once when nothing is unsaved, and asks otherwise', () => {
    expect(leaveDecision([])).toBe('leave');
    expect(leaveDecision(['/a.ts'])).toBe('confirm');
  });

  it('names the files whose changes would be dropped', () => {
    expect(unsavedChangesText(['/p/a.ts'], { '/p/a.ts': 'a.ts' })).toBe('a.ts has changes that are not saved. Leave and drop them?');
    expect(unsavedChangesText(['/p/a.ts', '/p/b.ts'], { '/p/a.ts': 'a.ts', '/p/b.ts': 'b.ts' })).toContain('2 files have changes that are not saved (a.ts, b.ts)');
  });
});

describe('leavesOnEscape', () => {
  it('leaves on Escape outside the editor', () => {
    expect(leavesOnEscape(key(inside(null)), false)).toBe(true);
    expect(leavesOnEscape(key(null), false)).toBe(true);
  });

  it('stays when the editor, a dialog or another handler used Escape', () => {
    expect(leavesOnEscape(key(inside('.monaco-editor')), false)).toBe(false);
    expect(leavesOnEscape(key(inside(null)), true)).toBe(false);
    expect(leavesOnEscape(key(inside(null), { defaultPrevented: true }), false)).toBe(false);
    expect(leavesOnEscape(key(inside(null), { key: 'Enter' }), false)).toBe(false);
  });
});
