/**
 * Rules for the Files page, the full-window form of the file viewer (like Settings). Leaving it
 * closes every open file; each editor saves pending auto-save text as it closes, but changes
 * made with Auto-save off would be lost, so leaving asks first when any are left.
 */

export type LeaveDecision = 'leave' | 'confirm';

export function leaveDecision(unsaved: readonly string[]): LeaveDecision {
  return unsaved.length > 0 ? 'confirm' : 'leave';
}

/** The question shown before unsaved changes are dropped. */
export function unsavedChangesText(unsaved: readonly string[], labels: Readonly<Record<string, string>>): string {
  const names = unsaved.map(path => labels[path] ?? path);
  if (names.length === 1) return `${names[0]} has changes that are not saved. Leave and drop them?`;
  return `${names.length} files have changes that are not saved (${names.join(', ')}). Leave and drop them?`;
}

interface EscapeEvent {
  key: string;
  defaultPrevented: boolean;
  target: EventTarget | null;
}

/**
 * Escape leaves the page, as it leaves Settings, unless something inside used it: the editor
 * (Escape closes its find box and suggestions), or a dialog that closes itself on Escape.
 */
export function leavesOnEscape(event: EscapeEvent, dialogOpen: boolean): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || dialogOpen) return false;
  const target = event.target as { closest?: (selector: string) => unknown } | null;
  return !target?.closest?.('.monaco-editor');
}
