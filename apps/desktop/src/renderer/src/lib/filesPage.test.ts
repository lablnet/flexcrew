import { describe, expect, it } from 'vitest';
import { dropChangesLabel, filesLostBy, leavesOnEscape, unsavedChangesText } from './filesPage.js';

const key = (target: unknown, extra: Partial<{ key: string; defaultPrevented: boolean }> = {}) =>
  ({ key: 'Escape', defaultPrevented: false, target: target as EventTarget, ...extra });
const inside = (selector: string | null) => ({ closest: (wanted: string) => (wanted === selector ? {} : null) });

describe('what an action on the Files page would lose', () => {
  it('asks only about files whose changes would be lost', () => {
    expect(filesLostBy({ kind: 'leave' }, [])).toEqual([]);
    expect(filesLostBy({ kind: 'dock' }, ['/a'])).toEqual(['/a']);
    expect(filesLostBy({ kind: 'close', path: '/b' }, ['/a'])).toEqual([]);
    expect(filesLostBy({ kind: 'close', path: '/a' }, ['/a', '/b'])).toEqual(['/a']);
  });

  it('names the files and what will happen', () => {
    expect(unsavedChangesText({ kind: 'leave' }, ['/p/a.ts'], { '/p/a.ts': 'a.ts' })).toBe('a.ts has changes that are not saved. Leave and drop the changes?');
    expect(unsavedChangesText({ kind: 'dock' }, ['/p/a.ts', '/p/b.ts'], { '/p/a.ts': 'a.ts', '/p/b.ts': 'b.ts' })).toBe('2 files have changes that are not saved (a.ts, b.ts). Dock them and drop the changes?');
    expect(unsavedChangesText({ kind: 'close', path: '/p/a.ts' }, ['/p/a.ts'], { '/p/a.ts': 'a.ts' })).toContain('Close it and drop the changes?');
  });
});

describe('leavesOnEscape', () => {
  it('leaves on Escape outside the editor', () => {
    expect(leavesOnEscape(key(inside(null)), false)).toBe(true);
    expect(leavesOnEscape(key(null), false)).toBe(true);
  });

  it('stays when the editor, a dialog, a layer over the page or another handler used Escape', () => {
    expect(leavesOnEscape(key(inside('.monaco-editor')), false)).toBe(false);
    expect(leavesOnEscape(key(inside(null)), true)).toBe(false);
    expect(leavesOnEscape(key(inside(null)), false, true)).toBe(false);
    expect(leavesOnEscape(key(inside(null), { defaultPrevented: true }), false)).toBe(false);
    expect(leavesOnEscape(key(inside(null), { key: 'Enter' }), false)).toBe(false);
  });

  it('names the button after what would be done', () => {
    expect(dropChangesLabel({ kind: 'leave' })).toBe('Leave and drop changes');
    expect(dropChangesLabel({ kind: 'dock' })).toBe('Dock and drop changes');
    expect(dropChangesLabel({ kind: 'close', path: '/a' })).toBe('Close and drop changes');
  });
});
