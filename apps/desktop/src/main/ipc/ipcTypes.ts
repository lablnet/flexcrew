import type { IpcMainInvokeEvent } from 'electron';

/** Shared IPC handler registrar signature across all desktop main-process modules. */
export type IpcHandle = (
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: any[]) => unknown,
) => void;
