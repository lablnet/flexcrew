/**
 * Pure state of the editable file pane. The host does the reading, the scope checks and the
 * revision check (core `services/workspace/fileEditing.ts`); this decides what the pane shows and
 * when a save may be sent.
 */
import type { FileRevision, OpenedFile, SaveResult } from '@flexcrew/core/services/workspace/fileEditing.js';
import { createPersistedFlag } from './persistedFlag.js';

/** How long typing must pause before an auto-save is sent. */
export const AUTO_SAVE_DELAY_MS = 800;

/** Auto-save preference, on by default; off gives explicit Save and Cancel. */
export const fileAutoSave = createPersistedFlag('flexcrew.fileEditor.autoSave.v1', true);

export interface FileConflict {
  /** What is on disk now; null when the file was deleted. */
  current: { content: string; revision: FileRevision } | null;
}

export type FileEditorState =
  | { status: 'idle' }
  | { status: 'loading'; filePath: string }
  | { status: 'error'; filePath: string; message: string }
  | {
      status: 'ready';
      filePath: string;
      fullPath: string;
      /** Contents as last read from or written to disk. */
      saved: string;
      /** What the editor shows. */
      draft: string;
      revision: FileRevision;
      readOnlyReason?: string;
      saving: boolean;
      conflict?: FileConflict;
      /** A save that failed for another reason (shown; the text is kept). */
      saveError?: string;
    };

export type FileEditorEvent =
  | { type: 'open'; filePath: string }
  | { type: 'close' }
  | { type: 'opened'; filePath: string; file: OpenedFile }
  | { type: 'open-failed'; filePath: string; message: string }
  | { type: 'edit'; text: string }
  | { type: 'save-started' }
  | { type: 'save-finished'; sent: string; result: SaveResult }
  | { type: 'save-failed'; message: string }
  /** Cancel: drop unsaved text and show the saved contents again. */
  | { type: 'revert' }
  /** Discard after a conflict: take what is on disk. */
  | { type: 'take-disk-version' };

export const FILE_EDITOR_IDLE: FileEditorState = { status: 'idle' };

export function fileEditorReducer(state: FileEditorState, event: FileEditorEvent): FileEditorState {
  switch (event.type) {
    case 'open':
      return { status: 'loading', filePath: event.filePath };
    case 'close':
      return FILE_EDITOR_IDLE;
    case 'opened':
      // A reply for a file that is no longer the open one is dropped.
      if (state.status !== 'loading' || state.filePath !== event.filePath) return state;
      return {
        status: 'ready',
        filePath: event.filePath,
        fullPath: event.file.fullPath,
        saved: event.file.content,
        draft: event.file.content,
        revision: event.file.revision,
        readOnlyReason: event.file.readOnlyReason,
        saving: false,
      };
    case 'open-failed':
      if (state.status !== 'loading' || state.filePath !== event.filePath) return state;
      return { status: 'error', filePath: event.filePath, message: event.message };
    default:
      break;
  }
  if (state.status !== 'ready') return state;

  switch (event.type) {
    case 'edit':
      if (state.readOnlyReason) return state;
      return { ...state, draft: event.text, saveError: undefined };
    case 'save-started':
      return { ...state, saving: true, saveError: undefined };
    case 'save-finished':
      if (event.result.status === 'conflict') return { ...state, saving: false, conflict: { current: event.result.current } };
      // The user may have typed while the save was in flight: keep their newer text as the draft.
      return { ...state, saving: false, saved: event.sent, revision: event.result.revision, conflict: undefined };
    case 'save-failed':
      return { ...state, saving: false, saveError: event.message };
    case 'revert':
      return { ...state, draft: state.saved, saveError: undefined };
    case 'take-disk-version': {
      const current = state.conflict?.current;
      if (!current) return state;
      return { ...state, saved: current.content, draft: current.content, revision: current.revision, conflict: undefined, saveError: undefined };
    }
    default:
      return state;
  }
}

export function isDirty(state: FileEditorState): boolean {
  return state.status === 'ready' && state.draft !== state.saved;
}

/** Whether a save may be sent now (never while one is in flight or a conflict awaits the user). */
export function canSave(state: FileEditorState): boolean {
  return state.status === 'ready' && !state.readOnlyReason && !state.saving && !state.conflict && isDirty(state);
}

/**
 * Whether closing the file now would lose changes. Closing saves pending text when Auto-save is on
 * (`flush`), so only text that cannot be saved that way is at risk: Auto-save off, a conflict
 * waiting for the user, or a view-only file.
 */
export function wouldLoseChanges(state: FileEditorState, autoSave: boolean): boolean {
  if (!isDirty(state) || state.status !== 'ready') return false;
  return !(autoSave && (canSave(state) || state.saving));
}

/** Whether auto-save should schedule a save for the current text. */
export function shouldAutoSave(state: FileEditorState, autoSave: boolean): boolean {
  return autoSave && canSave(state);
}

export type FileStatusTone = 'muted' | 'ok' | 'warn' | 'error';

/** The one-line status beside the file name. */
export function fileStatus(state: FileEditorState, autoSave: boolean): { text: string; tone: FileStatusTone } {
  if (state.status !== 'ready') return { text: '', tone: 'muted' };
  if (state.readOnlyReason) return { text: 'View only', tone: 'muted' };
  if (state.conflict) return { text: state.conflict.current ? 'Changed on disk' : 'Deleted on disk', tone: 'warn' };
  if (state.saveError) return { text: 'Not saved', tone: 'error' };
  if (state.saving) return { text: 'Saving…', tone: 'muted' };
  if (isDirty(state)) return { text: autoSave ? 'Saving soon…' : 'Unsaved changes', tone: 'warn' };
  return { text: 'Saved', tone: 'ok' };
}

/** Plain-language explanation shown in the conflict bar. */
export function conflictMessage(conflict: FileConflict): string {
  return conflict.current
    ? 'This file changed on disk after you opened it. Keep your version (Override) or take the version on disk (Discard).'
    : 'This file was deleted or moved after you opened it. Your text is still here; copy it if you need it.';
}

/** Editor language for a file name. */
export function editorLanguage(filePath: string): string {
  const extension = filePath.split('.').pop()?.toLowerCase();
  switch (extension) {
    case 'ts': case 'mts': case 'cts': case 'tsx':
      return 'typescript';
    case 'js': case 'mjs': case 'cjs': case 'jsx':
      return 'javascript';
    case 'html': case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'json':
      return 'json';
    case 'md': case 'markdown':
      return 'markdown';
    case 'py':
      return 'python';
    case 'sh': case 'bash': case 'zsh':
      return 'shell';
    case 'yml': case 'yaml':
      return 'yaml';
    case 'rs':
      return 'rust';
    case 'go':
      return 'go';
    case 'sql':
      return 'sql';
    case 'xml': case 'svg':
      return 'xml';
    default:
      return 'plaintext';
  }
}
