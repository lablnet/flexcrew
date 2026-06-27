/** Readable text for a failed IPC call. Electron wraps main-process errors as "Error invoking remote method '…': Error: <message>". */
export function ipcErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : '';
  return raw.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') || fallback;
}
