/** Current selection inside a text field; `null` means "no caret known" (append at the end). */
export interface TextSelection {
  start: number;
  end: number;
}

export interface CaretInsertion {
  next: string;
  caret: number;
}

/**
 * Insert a dictated phrase at the caret (replacing any selection), adding a separating
 * space on either side only when the neighbouring text does not already have one.
 * Pure so composers can compute the next value outside React state updaters.
 */
export function insertAtCaret(current: string, chunk: string, selection: TextSelection | null): CaretInsertion {
  const clean = chunk.trim();
  if (!clean) return { next: current, caret: selection?.end ?? current.length };

  const start = clampIndex(selection?.start ?? current.length, current.length);
  const end = Math.max(start, clampIndex(selection?.end ?? start, current.length));
  const before = current.slice(0, start);
  const after = current.slice(end);
  const leading = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
  const trailing = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${leading}${clean}${trailing}`;
  return { next: `${before}${inserted}${after}`, caret: before.length + inserted.length };
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return length;
  return Math.min(Math.max(0, Math.trunc(index)), length);
}

/** Read the selection of a text field when its value still matches what we are editing. */
export function readSelection(
  el: { value: string; selectionStart: number | null; selectionEnd: number | null } | null | undefined,
  expectedValue: string
): TextSelection | null {
  if (!el || el.value !== expectedValue) return null;
  if (typeof el.selectionStart !== 'number') return null;
  return { start: el.selectionStart, end: typeof el.selectionEnd === 'number' ? el.selectionEnd : el.selectionStart };
}
