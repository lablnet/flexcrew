/** The part of Monaco's diff editor that reporting the changed file's selection needs. */
export interface SelectionReportingEditor {
  getModifiedEditor(): {
    getSelection(): { startLineNumber: number; endLineNumber: number } | null;
    onDidChangeCursorSelection(listener: () => void): unknown;
    onMouseUp(listener: () => void): unknown;
    onDidFocusEditorText(listener: () => void): unknown;
  };
}

/**
 * Report the lines selected in the changed (right-hand) file. A click on the line the cursor is already on changes no
 * selection, so a click and the editor gaining focus report the line too.
 */
export function reportModifiedSelection(editor: SelectionReportingEditor, report: (selection: { startLine: number; endLine: number }) => void): void {
  const modified = editor.getModifiedEditor();
  const send = () => {
    const range = modified.getSelection();
    if (range) report({ startLine: range.startLineNumber, endLine: range.endLineNumber });
  };
  modified.onDidChangeCursorSelection(send);
  modified.onMouseUp(send);
  modified.onDidFocusEditorText(send);
}
