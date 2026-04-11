/** Normalize pasted terminal text for the input buffer. */
export function sanitizePastedText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}

export function insertTextAtCursor(
  value: string,
  cursorPosition: number,
  insertion: string
): { value: string; cursorPosition: number } {
  const left = value.slice(0, cursorPosition);
  const right = value.slice(cursorPosition);
  const nextValue = left + insertion + right;
  return {
    value: nextValue,
    cursorPosition: cursorPosition + insertion.length,
  };
}