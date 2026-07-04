/** True for errors produced by a superseded call start or an aborted capture/fetch step. */
export function isCancelledError(error: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}
