import type { IpcMainInvokeEvent, WebContents } from 'electron';

const trusted = new Set<number>();

/** Register the application renderer for privileged IPC and revoke it on destruction. */
export function trustApplicationContents(contents: WebContents): void {
  trusted.add(contents.id);
  contents.once('destroyed', () => trusted.delete(contents.id));
}

/** Check whether a WebContents belongs to a trusted FlexCrew application window (never remote pages). */
export function isTrustedApplicationContents(contents: WebContents | null | undefined): boolean {
  return !!contents && trusted.has(contents.id);
}

/** Reject embedded web pages, subframes, and other untrusted IPC senders. */
export function assertApplicationSender(event: IpcMainInvokeEvent): void {
  if (!trusted.has(event.sender.id) || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('IPC is available only to the application main frame.');
  }
}
