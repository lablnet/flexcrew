import { describe, expect, it } from 'vitest';
import {
  FILE_EDITOR_IDLE, canSave, conflictMessage, editorLanguage, fileEditorReducer, fileStatus, isDirty, shouldAutoSave, wouldLoseChanges,
  type FileEditorEvent, type FileEditorState,
} from './fileEditor.js';

const rev = (n: number) => ({ mtimeMs: n, hash: String(n).padStart(64, '0') });
const run = (events: FileEditorEvent[], start: FileEditorState = FILE_EDITOR_IDLE) => events.reduce(fileEditorReducer, start);
const opened = (over: Partial<{ readOnlyReason: string }> = {}) =>
  run([{ type: 'open', filePath: 'a.ts' }, { type: 'opened', filePath: 'a.ts', file: { fullPath: '/w/a.ts', content: 'one', revision: rev(1), ...over } }]);

describe('file editor state', () => {
  it('loads a file and starts clean', () => {
    const state = opened();
    expect(state).toMatchObject({ status: 'ready', saved: 'one', draft: 'one', saving: false });
    expect(isDirty(state)).toBe(false);
    expect(canSave(state)).toBe(false);
    expect(fileStatus(state, true)).toEqual({ text: 'Saved', tone: 'ok' });
  });

  it('ignores a reply for a file that is no longer open', () => {
    const state = run([{ type: 'open', filePath: 'a.ts' }, { type: 'open', filePath: 'b.ts' },
      { type: 'opened', filePath: 'a.ts', file: { fullPath: '/w/a.ts', content: 'stale', revision: rev(1) } }]);
    expect(state).toEqual({ status: 'loading', filePath: 'b.ts' });
    expect(run([{ type: 'open-failed', filePath: 'a.ts', message: 'x' }], state)).toEqual(state);
  });

  it('shows a load failure', () => {
    expect(run([{ type: 'open', filePath: 'a.ts' }, { type: 'open-failed', filePath: 'a.ts', message: 'outside' }]))
      .toEqual({ status: 'error', filePath: 'a.ts', message: 'outside' });
  });

  it('tracks edits and saves, moving to the new revision', () => {
    let state = run([{ type: 'edit', text: 'two' }], opened());
    expect(isDirty(state)).toBe(true);
    expect(canSave(state)).toBe(true);
    expect(fileStatus(state, true).text).toBe('Saving soon…');
    expect(fileStatus(state, false).text).toBe('Unsaved changes');
    state = run([{ type: 'save-started' }], state);
    expect(canSave(state)).toBe(false);
    expect(fileStatus(state, true).text).toBe('Saving…');
    state = run([{ type: 'save-finished', sent: 'two', result: { status: 'saved', revision: rev(2) } }], state);
    expect(state).toMatchObject({ saved: 'two', draft: 'two', revision: rev(2), saving: false });
    expect(isDirty(state)).toBe(false);
  });

  it('keeps text typed while a save was in flight as unsaved', () => {
    const state = run([{ type: 'edit', text: 'two' }, { type: 'save-started' }, { type: 'edit', text: 'two!' },
      { type: 'save-finished', sent: 'two', result: { status: 'saved', revision: rev(2) } }], opened());
    expect(state).toMatchObject({ saved: 'two', draft: 'two!' });
    expect(canSave(state)).toBe(true);
  });

  it('stops saving on a conflict until the user chooses', () => {
    const conflict = run([{ type: 'edit', text: 'mine' }, { type: 'save-started' },
      { type: 'save-finished', sent: 'mine', result: { status: 'conflict', current: { content: 'theirs', revision: rev(9) } } }], opened());
    expect(conflict).toMatchObject({ draft: 'mine', saved: 'one', conflict: { current: { content: 'theirs' } } });
    expect(canSave(conflict)).toBe(false);
    expect(shouldAutoSave(conflict, true)).toBe(false);
    expect(fileStatus(conflict, true)).toEqual({ text: 'Changed on disk', tone: 'warn' });

    const discarded = run([{ type: 'take-disk-version' }], conflict);
    expect(discarded).toMatchObject({ draft: 'theirs', saved: 'theirs', revision: rev(9), conflict: undefined });

    // Override: the host saved the user's text over the disk version.
    const overridden = run([{ type: 'save-started' }, { type: 'save-finished', sent: 'mine', result: { status: 'saved', revision: rev(10) } }], conflict);
    expect(overridden).toMatchObject({ draft: 'mine', saved: 'mine', revision: rev(10), conflict: undefined });
  });

  it('keeps the text when the file was deleted', () => {
    const state = run([{ type: 'edit', text: 'mine' }, { type: 'save-started' },
      { type: 'save-finished', sent: 'mine', result: { status: 'conflict', current: null } }], opened());
    expect(state).toMatchObject({ draft: 'mine' });
    expect(fileStatus(state, true).text).toBe('Deleted on disk');
    expect(run([{ type: 'take-disk-version' }], state)).toBe(state);
    expect(conflictMessage({ current: null })).toMatch(/deleted or moved/);
    expect(conflictMessage({ current: { content: '', revision: rev(1) } })).toMatch(/Override/);
  });

  it('Cancel drops unsaved text', () => {
    const state = run([{ type: 'edit', text: 'two' }, { type: 'revert' }], opened());
    expect(state).toMatchObject({ draft: 'one' });
    expect(isDirty(state)).toBe(false);
  });

  it('keeps the text and reports a failed save', () => {
    const state = run([{ type: 'edit', text: 'two' }, { type: 'save-started' }, { type: 'save-failed', message: 'disk full' }], opened());
    expect(state).toMatchObject({ draft: 'two', saving: false, saveError: 'disk full' });
    expect(fileStatus(state, true)).toEqual({ text: 'Not saved', tone: 'error' });
    expect(run([{ type: 'edit', text: 'three' }], state)).toMatchObject({ saveError: undefined });
  });

  it('never edits or saves a view-only file', () => {
    const state = run([{ type: 'edit', text: 'two' }], opened({ readOnlyReason: 'View only' }));
    expect(state).toMatchObject({ draft: 'one' });
    expect(canSave(state)).toBe(false);
    expect(fileStatus(state, true).text).toBe('View only');
  });

  it('auto-saves only when it is on and a save is possible', () => {
    const dirty = run([{ type: 'edit', text: 'two' }], opened());
    expect(shouldAutoSave(dirty, true)).toBe(true);
    expect(shouldAutoSave(dirty, false)).toBe(false);
    expect(shouldAutoSave(opened(), true)).toBe(false);
    expect(shouldAutoSave(run([{ type: 'save-started' }], dirty), true)).toBe(false);
  });

  it('closing forgets everything; events on a closed pane do nothing', () => {
    expect(run([{ type: 'close' }], opened())).toBe(FILE_EDITOR_IDLE);
    expect(run([{ type: 'edit', text: 'x' }, { type: 'save-started' }, { type: 'revert' }])).toBe(FILE_EDITOR_IDLE);
  });

  it('picks an editor language by extension', () => {
    expect(editorLanguage('src/a.tsx')).toBe('typescript');
    expect(editorLanguage('run.SH')).toBe('shell');
    expect(editorLanguage('notes')).toBe('plaintext');
  });
});

describe('wouldLoseChanges', () => {
  const ready = (fields: Record<string, unknown>) => ({ status: 'ready', fullPath: '/a', draft: 'new', saved: 'old', revision: { mtimeMs: 1, hash: 'h' }, saving: false, ...fields }) as never;

  it('is false when Auto-save will write the text as the file closes', () => {
    expect(wouldLoseChanges(ready({}), true)).toBe(false);
    expect(wouldLoseChanges(ready({ saving: true }), true)).toBe(false);
    expect(wouldLoseChanges(ready({ draft: 'old' }), false)).toBe(false);
  });

  it('is true for changes nothing will save: Auto-save off, a conflict, a view-only file', () => {
    expect(wouldLoseChanges(ready({}), false)).toBe(true);
    expect(wouldLoseChanges(ready({ conflict: { current: null } }), true)).toBe(true);
    expect(wouldLoseChanges(ready({ readOnlyReason: 'view-only' }), true)).toBe(true);
  });
});
