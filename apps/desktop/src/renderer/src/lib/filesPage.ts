/**
 * Rules for the Files page, the full-window form of the file viewer (like Settings). Leaving it,
 * docking the files or closing one file unmounts editors. Each editor saves pending Auto-save
 * text as it closes, so only files whose changes would still be lost (`wouldLoseChanges`: Auto-save
 * off, a conflict) make these ask first.
 */

/** What the user asked for: leave the page, move the files to the dock, or close one file. */
export type FilesPageAction = { kind: 'leave' } | { kind: 'dock' } | { kind: 'close'; path: string };

/** The files whose changes `action` would lose (an empty list: do it at once). */
export function filesLostBy(action: FilesPageAction, atRisk: readonly string[]): readonly string[] {
  return action.kind === 'close' ? atRisk.filter(path => path === action.path) : atRisk;
}

const DROP_LABEL: Record<FilesPageAction['kind'], string> = { leave: 'Leave and drop changes', dock: 'Dock and drop changes', close: 'Close and drop changes' };

/** The button that goes ahead with `action` and loses the changes. */
export function dropChangesLabel(action: FilesPageAction): string {
  return DROP_LABEL[action.kind];
}

const ACTION_WORD: Record<FilesPageAction['kind'], string> = { leave: 'Leave', dock: 'Dock them', close: 'Close it' };

/** The question shown before unsaved changes are dropped. */
export function unsavedChangesText(action: FilesPageAction, lost: readonly string[], labels: Readonly<Record<string, string>>): string {
  const names = lost.map(path => labels[path] ?? path);
  const question = `${ACTION_WORD[action.kind]} and drop the changes?`;
  if (names.length === 1) return `${names[0]} has changes that are not saved. ${question}`;
  return `${names.length} files have changes that are not saved (${names.join(', ')}). ${question}`;
}

interface EscapeEvent {
  key: string;
  defaultPrevented: boolean;
  target: EventTarget | null;
}

/**
 * Escape leaves the page, as it leaves Settings, unless something inside used it: the editor
 * (Escape closes its find box and suggestions), a dialog that closes itself on Escape, or a
 * layer drawn over the page (`covered`: Settings, a call), which owns the key.
 */
export function leavesOnEscape(event: EscapeEvent, dialogOpen: boolean, covered = false): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || dialogOpen || covered) return false;
  const target = event.target as { closest?: (selector: string) => unknown } | null;
  return !target?.closest?.('.monaco-editor');
}
