/**
 * Monaco's diff editor can throw while its own services shut down ("InstantiationService has been
 * disposed" inside an aggregated error). React calls `dispose` while unmounting, so an exception
 * there takes the whole window down. The editor is gone either way, so the error is swallowed.
 * Returns the same object, so it can be used inline in `onMount`.
 */
export function guardDispose<T extends { dispose(): void }>(editor: T, onError: (error: unknown) => void = () => undefined): T {
  const dispose = editor.dispose.bind(editor);
  editor.dispose = () => {
    try {
      dispose();
    } catch (error) {
      onError(error);
    }
  };
  return editor;
}
