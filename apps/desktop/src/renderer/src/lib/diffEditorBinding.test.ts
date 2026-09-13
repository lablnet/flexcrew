import { describe, expect, it } from 'vitest';
import { reportModifiedSelection } from './diffEditorBinding.js';

describe('reportModifiedSelection', () => {
  it('reports the selected lines on a selection change, a click and focus, and nothing without a selection', () => {
    const listeners: Record<string, () => void> = {};
    let range: { startLineNumber: number; endLineNumber: number } | null = { startLineNumber: 3, endLineNumber: 5 };
    const editor = { getModifiedEditor: () => ({
      getSelection: () => range,
      onDidChangeCursorSelection: (listener: () => void) => { listeners.selection = listener; },
      onMouseUp: (listener: () => void) => { listeners.mouse = listener; },
      onDidFocusEditorText: (listener: () => void) => { listeners.focus = listener; },
    }) };
    const reported: Array<{ startLine: number; endLine: number }> = [];
    reportModifiedSelection(editor, selection => reported.push(selection));
    for (const name of ['selection', 'mouse', 'focus']) listeners[name]!();
    expect(reported).toEqual(Array(3).fill({ startLine: 3, endLine: 5 }));
    range = null;
    listeners.selection!();
    expect(reported).toHaveLength(3);
  });
});
